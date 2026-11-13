// Файл .ics — «Добавить в календарь» (iPhone, Android, Outlook). Напоминание за час.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/([,;])/g, '\\$1')
// в URL — только http(s) и без переводов строк
const safeUrl = (u: string) => (/^https?:\/\/[^\s]+$/i.test(u) ? u : '')
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function eventIcs(e: { id: string; title: string; starts_at: string; location?: string | null; description?: string | null }, url: string) {
  const start = new Date(e.starts_at)
  const end = new Date(start.getTime() + 2 * 3600_000)
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Narxoz Portal//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@narxoz-portal`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    `DESCRIPTION:${esc((e.description ? e.description + '\n\n' : '') + url)}`,
    ...(safeUrl(url) ? [`URL:${safeUrl(url)}`] : []),
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

export function downloadIcs(e: Parameters<typeof eventIcs>[0], url: string) {
  const blob = new Blob([eventIcs(e, url)], { type: 'text/calendar;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${e.title.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40) || 'event'}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
