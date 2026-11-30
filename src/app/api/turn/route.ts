import { createHmac } from 'crypto'
import { createClient } from '@/lib/supabase/server'

// Адреса для соединения звонка (WebRTC).
// STUN помогает устройствам найти друг друга; TURN — запасной «ретранслятор», когда напрямую нельзя
// (мобильный интернет, строгий Wi-Fi). TURN выдаём только вошедшим и с временным паролем на 6 часов:
// пароль = HMAC(TURN_SECRET, "срок:id"), как ждёт coturn с use-auth-secret. Сам TURN_SECRET в браузер не уходит.
export const dynamic = 'force-dynamic'
const H = { 'Cache-Control': 'no-store' }

const list = (v: string | undefined) =>
  (v || '').split(',').map((s) => s.trim()).filter((s) => /^(stun|turns?):/i.test(s))

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401, headers: H })

  const stun = list(process.env.STUN_URLS)
  const iceServers: { urls: string[]; username?: string; credential?: string }[] = [
    { urls: stun.length ? stun : ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]
  const secret = process.env.TURN_SECRET
  const turn = list(process.env.TURN_URLS)
  if (secret && turn.length) {
    const username = `${Math.floor(Date.now() / 1000) + 6 * 3600}:${user.id}`
    const credential = createHmac('sha1', secret).update(username).digest('base64')
    iceServers.push({ urls: turn, username, credential })
  }
  return Response.json({ iceServers }, { headers: H })
}
