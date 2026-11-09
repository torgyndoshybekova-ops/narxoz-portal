// Медпункт и служба поддержки: общие типы, списки и форматирование времени.
// Время показываем по Алматы (UTC+5) вручную — одинаково на сервере и в браузере, без расхождений при гидрации.

export const HELP_KINDS = ['faint', 'injury', 'pain', 'breath', 'allergy', 'other'] as const
export type HelpKind = (typeof HELP_KINDS)[number]
export type HelpStatus = 'new' | 'accepted' | 'arrived' | 'closed' | 'cancelled'
export const HELP_ACTIVE: HelpStatus[] = ['new', 'accepted', 'arrived']

export const PSYCH_TOPICS = ['study', 'relations', 'family', 'stress', 'health', 'other'] as const
export type PsychTopic = (typeof PSYCH_TOPICS)[number]
export type PsychStatus = 'new' | 'scheduled' | 'done' | 'cancelled'

export const BENEFITS = ['orphan', 'no_care', 'disability', 'low_income', 'large_family', 'other'] as const
export type Benefit = (typeof BENEFITS)[number]
export const SUPPORT_KINDS = ['meals', 'material', 'dorm', 'scholarship', 'consultation', 'other'] as const
export type SupportKind = (typeof SUPPORT_KINDS)[number]

export const KIND_EMOJI: Record<HelpKind, string> = { faint: '😵', injury: '🩹', pain: '🤒', breath: '😮‍💨', allergy: '🤧', other: '❓' }

export type HelpCall = {
  id: string; room: string; kind: HelpKind; note: string | null; status: HelpStatus
  created_at: string; accepted_at: string | null; arrived_at: string | null; closed_at: string | null; outcome: string | null
  caller?: string | null; group?: string | null
}

export type Cert = {
  id: string; student_id: string; date_from: string; date_to: string; file_name: string | null; note: string | null
  status: 'pending' | 'approved' | 'rejected'; review_note: string | null; excused_count: number; created_at: string
  url?: string | null; student?: string | null; group?: string | null; mine?: boolean
}

const p2 = (n: number) => String(n).padStart(2, '0')
const almaty = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000)

/** ДД.ММ ЧЧ:ММ по Алматы */
export function fmtAlmaty(iso: string) {
  const d = almaty(iso)
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`
}
/** ЧЧ:ММ по Алматы */
export function fmtAlmatyHM(iso: string) {
  const d = almaty(iso)
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`
}
/** ДД.ММ из YYYY-MM-DD */
export const fmtDate = (ymd: string) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}`
/** сегодня по Алматы, YYYY-MM-DD */
export const todayAlmaty = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)

export type One<T> = T | T[] | null
export const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

export const CERT_TONE = {
  pending: { bg: 'rgba(217,119,6,.12)', fg: '#B45309' },
  approved: { bg: 'rgba(22,128,61,.12)', fg: '#16803D' },
  rejected: { bg: 'rgba(185,28,28,.1)', fg: '#B91C1C' },
} as const

export const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
