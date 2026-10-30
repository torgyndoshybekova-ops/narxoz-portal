import type { Lang } from '@/lib/i18n/dict'
import { units, loc } from '@/lib/i18n/units'

const TZ = 'Asia/Almaty'

export function fmtDateTime(iso: string, lang: Lang = 'ru') {
  return new Date(iso).toLocaleString(loc(lang), {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function fmtTime(iso: string, lang: Lang = 'ru') {
  return new Date(iso).toLocaleTimeString(loc(lang), {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function minutesBetween(fromIso: string, toIso?: string | null) {
  const to = toIso ? new Date(toIso).getTime() : Date.now()
  return Math.max(0, Math.floor((to - new Date(fromIso).getTime()) / 60000))
}

export function fmtDuration(min: number, lang: Lang = 'ru') {
  const u = units(lang)
  if (min < 1) return u.lt
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m} ${u.min}`
  if (m === 0) return `${h} ${u.h}`
  return `${h} ${u.h} ${m} ${u.min}`
}
