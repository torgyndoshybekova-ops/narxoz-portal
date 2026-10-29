// Флаг Secure для cookie сессии. В облаке (HTTPS) всегда включён.
// В локальной сети по HTTP браузер отбросил бы такие cookie, поэтому
// режим локальной сети выставляет NEXT_PUBLIC_INSECURE_COOKIES=true.
export const COOKIE_SECURE =
  process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_INSECURE_COOKIES !== 'true'
