import { sameSite, crossSiteResponse } from '@/lib/sameSite'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { clientIp, emailKey, logAttempt, loginBegin, loginFinish, LOGIN_IP_MAX, LOGIN_MAX } from '@/lib/authGuard'
import { verifyHuman, botIdBlocked, type HumanProof } from '@/lib/human'

// Вход через сервер: считаем неверные пароли и после 10 подряд закрываем вход в аккаунт на 15 минут.
export async function POST(request: Request) {
  if (!sameSite(request)) return crossSiteResponse() // только с нашего сайта
  let body: { email?: unknown; password?: unknown; human?: HumanProof }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'bad' }, { status: 400 })
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : ''
  if (!email || !password) return NextResponse.json({ error: 'bad' }, { status: 400 })
  // невидимая проверка «не бот» — до любых обращений к базе и паролю
  if (!(await verifyHuman(body.human)).ok || (await botIdBlocked())) return NextResponse.json({ error: 'bot' }, { status: 403 })

  const ip = clientIp(request)
  const key = emailKey(email)
  let begun: Awaited<ReturnType<typeof loginBegin>>
  try {
    begun = await loginBegin(key, ip)
  } catch {
    return NextResponse.json({ error: 'busy' }, { status: 503 })
  }
  const { st, id, legacy } = begun
  if (st.locked_until && Date.parse(st.locked_until) > Date.now()) {
    return NextResponse.json({ locked: true, until: st.locked_until, fails: st.fails }, { status: 423 })
  }
  // без известного адреса база считает общую «корзину» с повышенным порогом — лимит действует всегда
  if (st.ip_count >= LOGIN_IP_MAX) {
    return NextResponse.json({ error: 'ip' }, { status: 429 })
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    // слишком частые запросы к Supabase — это не неверный пароль, счётчик не трогаем
    if (error.status === 429) {
      if (id !== null) await loginFinish(id, null)
      return NextResponse.json({ error: 'ip' }, { status: 429 })
    }
    if (legacy) await logAttempt('login', key, ip, false)
    const fails = st.fails + 1
    if (fails >= LOGIN_MAX) {
      return NextResponse.json({ locked: true, until: new Date(Date.now() + 15 * 60_000).toISOString(), fails }, { status: 423 })
    }
    return NextResponse.json({ error: 'wrong', fails, left: LOGIN_MAX - fails }, { status: 401 })
  }
  if (id !== null) await loginFinish(id, true)
  else await logAttempt('login', key, ip, true)
  await loginAlert(supabase, request).catch(() => {})
  return NextResponse.json({ ok: true })
}

// Вход в аккаунт важной роли — уведомление в портал и Telegram: если это были не вы, сразу видно.
function device(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'устройство'
  const br = /Edg\//.test(ua) ? 'Edge' : /YaBrowser/.test(ua) ? 'Яндекс' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return br ? `${br}, ${os}` : os
}
async function loginAlert(supabase: Awaited<ReturnType<typeof createClient>>, request: Request) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  const admin = createAdminClient()
  const { data: p } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!p || !['admin', 'director', 'deputy', 'educator', 'registrar', 'nurse', 'psychologist', 'social_ped'].includes(p.role)) return
  const when = new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  await admin.from('notifications').insert({
    user_id: user.id,
    title: 'Вход в аккаунт',
    message: `${when} · ${device(request.headers.get('user-agent') || '')}. Если это были не вы — смените пароль.`,
    link: '/profile#security',
  })
}
