import { sameSite, crossSiteResponse } from '@/lib/sameSite'
import { NextResponse } from 'next/server'
import { createClient as createAnon } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { passwordProblem } from '@/lib/password'
import { clientIp, emailKey, loginBegin, loginFinish, logAttempt, LOGIN_MAX, LOGIN_IP_MAX } from '@/lib/authGuard'


// Смена пароля: текущий пароль проверяется на сервере с тем же счётчиком, что и вход.
// Подбирать текущий пароль из открытой сессии нельзя — после 10 ошибок аккаунт закрыт на 15 минут.
export async function POST(request: Request) {
  if (!sameSite(request)) return crossSiteResponse() // только с нашего сайта
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'auth' }, { status: 401 })
  let body: { current?: unknown; next?: unknown }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'bad' }, { status: 400 }) }
  const current = typeof body.current === 'string' ? body.current.slice(0, 200) : ''
  const next = typeof body.next === 'string' ? body.next.slice(0, 200) : ''
  if (!current || passwordProblem(next)) return NextResponse.json({ error: passwordProblem(next) === 'weak' ? 'weak' : 'bad' }, { status: 400 })

  // у кого включена 2FA — нужен свежий код (не старше 5 минут): украденная открытая сессия
  // плюс подсмотренный пароль ещё не дают сменить пароль
  const { data: aal, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (aalErr || !aal) return NextResponse.json({ error: 'busy' }, { status: 503 })
  if (aal.nextLevel === 'aal2') {
    const { error: stepUp } = await supabase.rpc('require_recent_mfa')
    if (stepUp) return NextResponse.json({ error: 'step_up' }, { status: 403 })
  } else {
    // 2FA обязательна (роль или включил админ), но ещё не настроена — сначала настройка 2FA, потом смена пароля
    const { data: req, error: reqErr } = await supabase.rpc('mfa_my_required')
    if (reqErr) return NextResponse.json({ error: 'busy' }, { status: 503 })
    if (req) return NextResponse.json({ error: 'mfa_setup' }, { status: 403 })
  }

  const ip = clientIp(request)
  const key = emailKey(user.email)
  let begun: Awaited<ReturnType<typeof loginBegin>>
  try { begun = await loginBegin(key, ip) } catch { return NextResponse.json({ error: 'busy' }, { status: 503 }) }
  const { st, id, legacy } = begun
  if (st.locked_until && Date.parse(st.locked_until) > Date.now()) {
    return NextResponse.json({ error: 'locked', until: st.locked_until }, { status: 423 })
  }
  // как на входе: после лимита по адресу база перестаёт записывать попытки — проверять пароль дальше нельзя
  if (st.ip_count >= LOGIN_IP_MAX || (id === null && !legacy)) {
    return NextResponse.json({ error: 'busy' }, { status: 429 })
  }

  // отдельный клиент без cookies: проверка пароля не трогает текущую сессию
  const probe = createAnon(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: wrong } = await probe.auth.signInWithPassword({ email: user.email, password: current })
  if (wrong) {
    if (wrong.status === 429) {
      if (id !== null) await loginFinish(id, null)
      return NextResponse.json({ error: 'busy' }, { status: 429 })
    }
    if (legacy) await logAttempt('login', key, ip, false)
    const fails = st.fails + 1
    return NextResponse.json({ error: fails >= LOGIN_MAX ? 'locked' : 'wrong', left: Math.max(0, LOGIN_MAX - fails) }, { status: fails >= LOGIN_MAX ? 423 : 401 })
  }
  // только эта проверочная сессия (без scope Supabase вышел бы на всех устройствах, включая текущее)
  await probe.auth.signOut({ scope: 'local' }).catch(() => {})
  if (id !== null) await loginFinish(id, true)
  else await logAttempt('login', key, ip, true)

  // меняем сервисным ключом: текущий пароль и код уже проверены выше. Так смена работает и при
  // включённом в Supabase «Secure password change», который закрывает смену пароля напрямую из браузера.
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { password: next })
  if (error) {
    console.error('[change-password]', error.message)
    // понятные причины (слабый пароль) — коротким кодом, остальное — общий ответ
    return NextResponse.json({ error: /weak|password/i.test(error.message) ? 'weak' : 'update' }, { status: 400 })
  }
  // пароль сменили — выходим на всех остальных устройствах (текущая сессия остаётся)
  await supabase.auth.signOut({ scope: 'others' }).catch(() => {})
  return NextResponse.json({ ok: true })
}
