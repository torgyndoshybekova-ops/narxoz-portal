import type { Lang } from '@/lib/i18n/dict'
import { units, loc } from '@/lib/i18n/units'

export function fmtDueShort(iso: string, lang: Lang = 'ru') {
  return new Date(iso).toLocaleString(loc(lang), {
    timeZone: 'Asia/Almaty',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function isOverdue(iso: string) {
  return new Date(iso).getTime() < Date.now()
}

export function hoursLeft(iso: string) {
  return Math.round((new Date(iso).getTime() - Date.now()) / 3600000)
}

export function fmtSize(b: number | null | undefined, lang: Lang = 'ru') {
  if (!b) return ''
  const u = units(lang)
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} ${u.kb}`
  return `${(b / 1024 / 1024).toFixed(1)} ${u.mb}`
}
