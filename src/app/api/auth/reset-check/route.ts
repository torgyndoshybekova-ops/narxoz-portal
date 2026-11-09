import { NextResponse } from 'next/server'
import { createClient as createAnon } from '@supabase/supabase-js'
import { clientIp, emailKey } from '@/lib/authGuard'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyHuman, botIdBlocked, type HumanProof } from '@/lib/human'

// Письмо «восстановить пароль» отправляет сервер: не больше 3 писем на одну почту и 10 с одного адреса в час.
// Ответ одинаковый и по времени не короче ~0,8 с, есть такая почта в портале или нет.
const MIN_MS = 800
const wait = (t0: number) => new Promise((r) => setTimeout(r, Math.max(0, MIN_MS - (Date.now() - t0))))

export async function POST(request: Request) {
  const t0 = Date.now()
  let email = ''
  let human: HumanProof | undefined
  try {
    const b = await request.json()
    human = b.human
    email = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 254) : ''
  } catch {
    return NextResponse.json({ error: 'bad' }, { status: 400 })
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'bad' }, { status: 400 })
  // невидимая проверка «не бот»: боты не засыпают почту письмами
  if (!verifyHuman(human).ok || (await botIdBlocked())) return NextResponse.json({ error: 'bot' }, { status: 403 })
  const ip = clientIp(request)
  const key = emailKey(email)
  // проверка лимита и запись попытки — одной операцией в базе (параллельные запросы не проскочат)
  const { data: allowed, error: rErr } = await createAdminClient().rpc('auth_reset_reserve', { p_key: key, p_ip: ip })
  if (rErr) {
    console.error('[reset] reserve', rErr.message)
    return NextResponse.json({ error: 'busy' }, { status: 503 })
  }
  if (!allowed) {
    await wait(t0)
    return NextResponse.json({ error: 'rate' }, { status: 429 })
  }

  // адрес страницы смены пароля — того сайта, с которого пришёл запрос (Supabase сверяет его со своим списком)
  const origin = request.headers.get('origin') || new URL(request.url).origin
  const anon = createAnon(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` })
  await wait(t0)
  if (error) {
    const m = `${error.message} ${error.code ?? ''}`.toLowerCase()
    if (error.status === 429 || m.includes('rate limit') || m.includes('over_email_send_rate_limit')) return NextResponse.json({ error: 'rate' }, { status: 429 })
    if (m.includes('not authorized')) return NextResponse.json({ error: 'unauth' }, { status: 400 })
    // подробности — только в лог сервера; пользователю одинаковый нейтральный ответ
    console.error('[reset]', error.status, error.message.slice(0, 200))
    return NextResponse.json({ error: 'fail' }, { status: 502 })
  }
  return NextResponse.json({ ok: true })
}
