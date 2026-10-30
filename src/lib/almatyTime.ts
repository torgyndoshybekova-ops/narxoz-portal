// Текущее время по Алматы (сервер Vercel работает по UTC, поэтому «сегодня» нельзя брать из new Date().getDay()).
export const COLLEGE_TZ = 'Asia/Almaty'

export function almatyNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: COLLEGE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const hour = Number(get('hour')) % 24
  const minute = Number(get('minute'))
  const dowMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
  return {
    dateISO: `${get('year')}-${get('month')}-${get('day')}`,
    dow: dowMap[get('weekday')] ?? 1,
    minutes: hour * 60 + minute,
  }
}

export function toMinutes(time: string | null | undefined): number {
  if (!time) return 0
  const [h, m] = time.slice(0, 5).split(':').map(Number)
  return h * 60 + m
}
