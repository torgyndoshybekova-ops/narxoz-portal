import { NextResponse } from 'next/server'
import { attemptState, clientIp, emailKey, logAttempt, type AttemptState } from '@/lib/authGuard'

// Перед письмом «восстановить пароль»: не больше 3 писем на одну почту и 10 с одного устройства в час.
export async function POST(request: Request) {
  let email = ''
  try {
    const b = await request.json()
    email = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 254) : ''
  } catch {
    return NextResponse.json({ error: 'bad' }, { status: 400 })
  }
  if (!email) return NextResponse.json({ error: 'bad' }, { status: 400 })
  const ip = clientIp(request)
  const key = emailKey(email)
  let st: AttemptState
  try {
    st = await attemptState('reset', key, ip)
  } catch {
    return NextResponse.json({ error: 'busy' }, { status: 503 })
  }
  if (st.sent >= 3 || st.ip_count >= 10) return NextResponse.json({ error: 'rate' }, { status: 429 })
  await logAttempt('reset', key, ip, true)
  return NextResponse.json({ ok: true })
}
