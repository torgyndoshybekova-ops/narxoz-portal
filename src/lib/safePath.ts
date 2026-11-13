// Только внутренний путь портала, иначе fallback. Защита от открытого редиректа:
// «//evil.com», «/\evil.com» (браузер читает обратный слэш как «/»), «javascript:», управляющие символы.
export function safeInternalPath(p: string | null | undefined, fallback = '/dashboard'): string {
  if (!p || typeof p !== 'string' || p.length > 2000) return fallback
  if (!p.startsWith('/') || p.startsWith('//') || p.includes('\\') || /[\u0000-\u001f\u007f]/.test(p)) return fallback
  try {
    // итоговый адрес должен остаться на том же сайте
    const u = new URL(p, 'https://portal.invalid')
    if (u.origin !== 'https://portal.invalid') return fallback
    return u.pathname + u.search + u.hash
  } catch {
    return fallback
  }
}

// Внешняя ссылка: только http(s). Старые записи в базе могли сохранить «javascript:» или «data:» —
// такую ссылку не показываем вовсе.
export function safeHttpUrl(u: string | null | undefined): string | null {
  if (!u || typeof u !== 'string' || u.length > 4000) return null
  try {
    const p = new URL(u)
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null
  } catch {
    return null
  }
}
