// только для сервера: учёт попыток входа, регистрации и восстановления пароля (таблица auth_attempts)
import { createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

export const LOGIN_MAX = 10 // после стольких неверных паролей вход закрывается
export const LOGIN_HINT = 5 // после стольких — подсказка «Забыли пароль?»
export const LOGIN_IP_MAX = 30 // неудачных входов с одного адреса за 15 минут

export type AttemptKind = 'login' | 'register' | 'reset'
export type AttemptState = { fails: number; ip_count: number; sent: number; locked_until: string | null }

// Адрес клиента — только из заголовка, который гарантированно ставит доверенный посредник:
//  • на Vercel — заголовки платформы;
//  • за Caddy (lan-secure.sh, портал слушает только 127.0.0.1) — X-Real-IP, его Caddy ставит из соединения
//    (скрипт выставляет TRUST_PROXY_IP=1).
// В остальных случаях (lan.sh по HTTP, без посредника) любой заголовок мог прислать сам клиент —
// адрес неизвестен, возвращаем '' и лимит «по адресу» не применяем. Лимит на аккаунт (10 попыток)
// от адреса не зависит и работает всегда.
export function clientIp(req: Request) {
  const h = (k: string) => req.headers.get(k)?.trim() || ''
  if (process.env.VERCEL) return (h('x-vercel-forwarded-for').split(',')[0].trim() || h('x-real-ip')).slice(0, 64)
  if (process.env.TRUST_PROXY_IP === '1') return h('x-real-ip').slice(0, 64)
  return ''
}

// почту не храним открытым текстом — только хеш
export const emailKey = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex')

export async function attemptState(kind: AttemptKind, key: string, ip: string): Promise<AttemptState> {
  const { data, error } = await createAdminClient().rpc('auth_attempt_state', { p_kind: kind, p_key: key, p_ip: ip })
  if (error || !data) {
    // миграция ещё не применена (функции нет) — не блокируем вход, иначе портал без неё не работал бы
    if (error && /PGRST202|Could not find the function|does not exist/i.test(`${error.code} ${error.message}`)) return { fails: 0, ip_count: 0, sent: 0, locked_until: null }
    // любой другой сбой — считаем проверку непройденной: лучше «попробуйте позже», чем вход без лимитов
    console.error('auth_attempt_state', error?.message)
    throw new Error('attempts_unavailable')
  }
  return data as AttemptState
}

export async function logAttempt(kind: AttemptKind, key: string, ip: string, ok: boolean) {
  await createAdminClient().rpc('auth_attempt_log', { p_kind: kind, p_key: key, p_ip: ip, p_ok: ok })
}

// Вход: проверка лимитов и запись попытки одним шагом в базе (параллельные запросы не обходят лимит).
// Попытка сразу считается неудачной; после верного пароля помечается удачной.
export async function loginBegin(key: string, ip: string): Promise<{ st: AttemptState; id: number | null; legacy: boolean }> {
  const { data, error } = await createAdminClient().rpc('auth_attempt_begin', { p_key: key, p_ip: ip })
  if (error && /PGRST202|Could not find the function|does not exist/i.test(`${error.code} ${error.message}`)) {
    // миграция 000008 ещё не применена — прежний порядок: проверка, потом запись
    return { st: await attemptState('login', key, ip), id: null, legacy: true }
  }
  if (error || !data) {
    console.error('auth_attempt_begin', error?.message)
    throw new Error('attempts_unavailable')
  }
  const d = data as AttemptState & { id?: number }
  return { st: d, id: d.id ?? null, legacy: false }
}

export async function loginFinish(id: number, ok: boolean | null) {
  await createAdminClient().rpc('auth_attempt_finish', { p_id: id, p_ok: ok })
}
