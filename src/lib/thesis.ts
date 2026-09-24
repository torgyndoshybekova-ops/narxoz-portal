export const STATUS: Record<string, { label: string; bg: string; color: string }> = {
  pending: { label: 'На утверждении', bg: 'var(--tint-amber)', color: '#B45309' },
  approved: { label: 'Утверждена', bg: 'var(--tint-green)', color: '#15803D' },
  rejected: { label: 'Отклонена', bg: 'var(--tint-red)', color: '#C41230' },
  defended: { label: 'Защищена', bg: 'var(--tint-blue)', color: '#1D4E89' },
}

export function currentAcademicYear() {
  const d = new Date()
  return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1
}

export function fmtDate(d: string) {
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}.${m}.${y}`
}

export function fmtSize(b: number | null) {
  if (!b) return ''
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} КБ`
  return `${(b / 1024 / 1024).toFixed(1)} МБ`
}

export function gradeStyle(v: number) {
  if (v >= 80) return { background: 'var(--tint-green)', color: '#15803D' }
  if (v >= 50) return { background: 'var(--tint-amber)', color: '#B45309' }
  return { background: 'var(--tint-red)', color: '#C41230' }
}
