import { publicDbMessage } from '@/lib/dbError'
import { redirect } from 'next/navigation'

// Обратная связь после серверного действия: возвращаемся на страницу с параметрами,
// а ActionToast показывает сообщение, прокручивает к элементу и подсвечивает его.
//   ok  — ключ перевода (fb.*) или готовый текст
//   hl  — id элемента на странице, который нужно показать (например book-<id>)
//   err — текст ошибки из базы (переводится через dbMsg)
function withParams(path: string, params: Record<string, string | undefined>) {
  const [base, hash] = path.split('#')
  const u = new URL(base, 'http://x')
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v)
  u.searchParams.set('t', Date.now().toString(36)) // одинаковое сообщение подряд тоже покажется
  return u.pathname + u.search + (hash ? '#' + hash : '')
}

export function done(path: string, ok = 'fb.saved', hl?: string): never {
  redirect(withParams(path, { ok, hl }))
}

export function failed(path: string, err: string): never {
  const safe = err.startsWith('fb.') || err.startsWith('dberr.') ? err : publicDbMessage(err) === 'db_error' ? 'fb.error' : err
  redirect(withParams(path, { err: safe.slice(0, 300) }))
}

// RLS молча отсекает чужие строки: ошибки нет, но и запись не изменилась.
// Поэтому запросы делаем с .select('id') и проверяем, что строка правда затронута.
export function applied(path: string, res: { error: { message: string } | null; data: unknown[] | null }, stale = 'fb.not_applied') {
  if (res.error) failed(path, res.error.message)
  if (!res.data?.length) failed(path, stale)
}
