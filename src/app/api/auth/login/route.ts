import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { attemptState, clientIp, emailKey, logAttempt, LOGIN_IP_MAX, LOGIN_MAX, type AttemptState } from '@/lib/authGuard'

// Вход через сервер: считаем неверные пароли и после 10 подряд закрываем вход в аккаунт на 15 минут.
export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'bad' }, { status: 400 })
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : ''
  if (!email || !password) return NextResponse.json({ error: 'bad' }, { status: 400 })

  const ip = clientIp(request)
  const key = emailKey(email)
  let st: AttemptState
  try {
    st = await attemptState('login', key, ip)
  } catch {
    return NextResponse.json({ error: 'busy' }, { status: 503 })
  }
  if (st.locked_until && Date.parse(st.locked_until) > Date.now()) {
    return NextResponse.json({ locked: true, until: st.locked_until, fails: st.fails }, { status: 423 })
  }
  if (st.ip_count >= LOGIN_IP_MAX) {
    return NextResponse.json({ error: 'ip' }, { status: 429 })
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    // слишком частые запросы к Supabase — это не неверный пароль, счётчик не трогаем
    if (error.status === 429) return NextResponse.json({ error: 'ip' }, { status: 429 })
    await logAttempt('login', key, ip, false)
    const fails = st.fails + 1
    if (fails >= LOGIN_MAX) {
      return NextResponse.json({ locked: true, until: new Date(Date.now() + 15 * 60_000).toISOString(), fails }, { status: 423 })
    }
    return NextResponse.json({ error: 'wrong', fails, left: LOGIN_MAX - fails }, { status: 401 })
  }
  await logAttempt('login', key, ip, true)
  return NextResponse.json({ ok: true })
}
