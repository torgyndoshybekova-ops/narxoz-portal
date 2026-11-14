// Политика безопасности контента (CSP) — обязательная, не «только отчёт».
// Скрипты: только с одноразовым nonce (его ставит proxy.ts на каждый запрос) и те, что они сами
// подгрузили ('strict-dynamic'). Внедрённый чужой <script> или onclick="..." браузер не выполнит.
// 'unsafe-inline' оставлен только для очень старых браузеров: если браузер понимает nonce, он его игнорирует.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supa = supabaseUrl ? new URL(supabaseUrl) : null
const supaOrigin = supa?.origin ?? ''
const supaWs = supaOrigin.replace(/^http/, 'ws')
// LAN: картинки, загруженные раньше по старому адресу базы (порт 8443)
const lanOld = process.env.LAN_MODE === 'true' && supa ? `https://${supa.hostname}:8443` : ''
const dev = process.env.NODE_ENV === 'development'
// Vercel BotID (только на Vercel) подгружает свою проверку, которая может использовать eval/WebAssembly.
// Она нужна лишь там, откуда идут защищённые запросы (вход, регистрация, сброс пароля), —
// на остальных страницах eval запрещён.
const vercel = !!process.env.VERCEL
const BOTID_PAGES = /^\/(login|register|forgot-password)(\/|$)/

export function buildCsp(nonce: string, path = '') {
  const botid = vercel && BOTID_PAGES.test(path)
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'${dev || botid ? " 'unsafe-eval'" : ''}${botid ? " 'wasm-unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // обложки книг — Open Library (картинки отдаются с archive.org)
    `img-src 'self' data: blob: ${supaOrigin} ${lanOld} https://covers.openlibrary.org https://*.archive.org`,
    "font-src 'self' data:",
    `connect-src 'self' ${supaOrigin} ${supaWs}`,
    `media-src 'self' blob: ${supaOrigin} ${lanOld}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ]
    .join('; ')
    .replace(/\s{2,}/g, ' ')
}
