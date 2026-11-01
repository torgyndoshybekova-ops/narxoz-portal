// только для сервера: учёт попыток входа, регистрации и восстановления пароля (таблица auth_attempts)
import { createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

export const LOGIN_MAX = 10 // после стольких неверных паролей вход закрывается
export const LOGIN_HINT = 5 // после стольких — подсказка «Забыли пароль?»
export const LOGIN_IP_MAX = 30 // неудачных входов с одного адреса за 15 минут

export type AttemptKind = 'login' | 'register' | 'reset'
export type AttemptState = { fails: number; ip_count: number; sent: number; locked_until: string | null }

export function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '').split(',')[0].trim().slice(0, 64) || 'local'
}

// почту не храним открытым текстом — только хеш
export const emailKey = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex')

export async function attemptState(kind: AttemptKind, key: string, ip: string): Promise<AttemptState> {
  const { data, error } = await createAdminClient().rpc('auth_attempt_state', { p_kind: kind, p_key: key, p_ip: ip })
  // если таблица ещё не создана (миграция не применена) — не блокируем вход
  if (error || !data) return { fails: 0, ip_count: 0, sent: 0, locked_until: null }
  return data as AttemptState
}

export async function logAttempt(kind: AttemptKind, key: string, ip: string, ok: boolean) {
  await createAdminClient().rpc('auth_attempt_log', { p_kind: kind, p_key: key, p_ip: ip, p_ok: ok })
}
