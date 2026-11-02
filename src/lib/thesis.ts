import type { Key, Lang } from '@/lib/i18n/dict'
import { units, loc } from '@/lib/i18n/units'

export const STATUS: Record<string, { label: Key; bg: string; color: string }> = {
  pending: { label: 'th.st_pending', bg: 'var(--tint-amber)', color: '#B45309' },
  approved: { label: 'th.st_approved', bg: 'var(--tint-green)', color: '#15803D' },
  rejected: { label: 'th.st_rejected', bg: 'var(--tint-red)', color: '#C41230' },
  defended: { label: 'th.st_defended', bg: 'var(--tint-blue)', color: '#1D4E89' },
}

// учебный год по времени Алматы (сервер Vercel работает в UTC: 1 сентября до 05:00 там ещё август)
export function currentAcademicYear() {
  const [y, m] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }).split('-').map(Number)
  return m >= 9 ? y : y - 1
}

export function fmtDate(d: string) {
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}.${m}.${y}`
}

export function fmtSize(b: number | null, lang: Lang = 'ru') {
  if (!b) return ''
  const u = units(lang)
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} ${u.kb}`
  return `${(b / 1024 / 1024).toFixed(1)} ${u.mb}`
}

export function gradeStyle(v: number) {
  if (v >= 80) return { background: 'var(--tint-green)', color: '#15803D' }
  if (v >= 50) return { background: 'var(--tint-amber)', color: '#B45309' }
  return { background: 'var(--tint-red)', color: '#C41230' }
}
