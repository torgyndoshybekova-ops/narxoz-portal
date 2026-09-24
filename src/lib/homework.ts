export function fmtDueShort(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', {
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

export function fmtSize(b: number | null | undefined) {
  if (!b) return ''
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} КБ`
  return `${(b / 1024 / 1024).toFixed(1)} МБ`
}
