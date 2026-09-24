const TZ = 'Asia/Almaty'

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('ru-RU', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function minutesBetween(fromIso: string, toIso?: string | null) {
  const to = toIso ? new Date(toIso).getTime() : Date.now()
  return Math.max(0, Math.floor((to - new Date(fromIso).getTime()) / 60000))
}

export function fmtDuration(min: number) {
  if (min < 1) return 'меньше минуты'
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m} мин`
  if (m === 0) return `${h} ч`
  return `${h} ч ${m} мин`
}
