// Общие типы и цвета статусов для «Сообщить о проблеме» (страницы /feedback и /admin/feedback)
export type ReportStatus = 'new' | 'in_progress' | 'fixed' | 'rejected'
export type Report = {
  id: string
  kind: 'bug' | 'idea' | 'other'
  message: string
  page: string | null
  status: ReportStatus
  admin_note: string | null
  created_at: string
  updated_at: string
}
export const REPORT_STATUSES: ReportStatus[] = ['new', 'in_progress', 'fixed', 'rejected']

export const RP_TONE: Record<ReportStatus, string> = {
  new: 'bg-red-500/15 text-red-600',
  in_progress: 'bg-amber-500/15 text-amber-600',
  fixed: 'bg-emerald-500/15 text-emerald-600',
  rejected: 'bg-gray-500/15 text-gray-500',
}

// коротко «браузер · система» из user-agent — для админа
export function shortUA(ua: string | null) {
  if (!ua) return '—'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '?'
  const br = /Edg\//.test(ua) ? 'Edge' : /YaBrowser/.test(ua) ? 'Яндекс' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '?'
  return `${br} · ${os}`
}
