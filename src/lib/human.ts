import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Невидимая защита от ботов на входе, регистрации и восстановлении пароля — без капчи.
// Три проверки, человек ничего не замечает:
//  1) ловушка (honeypot): скрытое поле, которое заполняют только боты;
//  2) время: между открытием формы и отправкой проходит хотя бы ~1,2 с (скрипт шлёт мгновенно);
//  3) задачка (proof-of-work): браузер в фоне подбирает число, чтобы sha256(соль:число) начинался
//     с HUMAN_BITS нулевых бит. Одному человеку — доли секунды, боту с тысячами запросов — дорого.
// Задачку выдаёт сервер и подписывает HMAC — хранить её не нужно. Работает и офлайн (без внешних сервисов).

export const HUMAN_BITS = 14 // ≈16 тыс. попыток в среднем — на телефоне < 0,5 с
const MIN_MS = 1200 // быстрее человек форму не заполнит
const TTL_MS = 15 * 60_000 // задачка действует 15 минут

// секрет подписи: отдельная переменная или производная от серверного ключа (в браузер не попадает)
const SECRET = process.env.HUMAN_SECRET || createHash('sha256').update('narxoz-human:' + (process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev')).digest('hex')
const sign = (s: string) => createHmac('sha256', SECRET).update(s).digest('hex')

export function issueChallenge() {
  const payload = `${randomBytes(12).toString('hex')}.${Date.now()}.${HUMAN_BITS}`
  return { token: `${payload}.${sign(payload)}`, bits: HUMAN_BITS }
}

// одна задачка — одна отправка (в пределах копии сервера; базу лимитов это не заменяет)
const used = new Map<string, number>()
function markUsed(salt: string): boolean {
  const now = Date.now()
  if (used.size > 5000) for (const [k, exp] of used) if (exp < now) used.delete(k)
  if (used.has(salt)) return false
  used.set(salt, now + TTL_MS)
  return true
}

function zeroBits(hex: string) {
  let n = 0
  for (const ch of hex) {
    const v = parseInt(ch, 16)
    if (v === 0) { n += 4; continue }
    return n + Math.clz32(v) - 28
  }
  return n
}

export type HumanProof = { token?: unknown; nonce?: unknown; hp?: unknown }
export type HumanResult = { ok: true } | { ok: false; reason: 'honeypot' | 'missing' | 'signature' | 'expired' | 'too_fast' | 'work' | 'replay' }

export function verifyHuman(p: HumanProof | null | undefined): HumanResult {
  if (!p || typeof p !== 'object') return { ok: false, reason: 'missing' }
  if (typeof p.hp === 'string' && p.hp.trim() !== '') return { ok: false, reason: 'honeypot' }
  if (typeof p.token !== 'string' || typeof p.nonce !== 'string' || p.nonce.length > 32) return { ok: false, reason: 'missing' }
  const parts = p.token.split('.')
  if (parts.length !== 4) return { ok: false, reason: 'signature' }
  const [salt, ts, bits, sig] = parts
  const want = Buffer.from(sign(`${salt}.${ts}.${bits}`), 'hex')
  const got = Buffer.from(sig, 'hex')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, reason: 'signature' }
  const age = Date.now() - Number(ts)
  if (!(age <= TTL_MS)) return { ok: false, reason: 'expired' }
  if (age < MIN_MS) return { ok: false, reason: 'too_fast' }
  const hash = createHash('sha256').update(`${salt}:${p.nonce}`).digest('hex')
  if (zeroBits(hash) < Number(bits)) return { ok: false, reason: 'work' }
  if (!markUsed(salt)) return { ok: false, reason: 'replay' }
  return { ok: true }
}

// Vercel BotID — второй невидимый слой, только на Vercel (в офлайн-режиме колледжа его нет)
export async function botIdBlocked(): Promise<boolean> {
  if (!process.env.VERCEL) return false
  try {
    const { checkBotId } = await import('botid/server')
    const v = await checkBotId()
    return v.isBot
  } catch {
    return false // сбой сервиса не должен закрывать вход людям
  }
}
