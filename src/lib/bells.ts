export const BELLS = [
  { n: 1, start: '08:00', end: '08:45' },
  { n: 2, start: '08:50', end: '09:35' },
  { n: 3, start: '09:40', end: '10:25' },
  { n: 4, start: '11:20', end: '12:05' },
  { n: 5, start: '12:10', end: '12:55' },
  { n: 6, start: '13:00', end: '13:45' },
  { n: 7, start: '13:50', end: '14:35' },
  { n: 8, start: '14:40', end: '15:25' },
]

export const LUNCH = { start: '10:30', end: '11:15' }

export function lessonNumber(start: string | null | undefined): number | null {
  if (!start) return null
  const t = start.slice(0, 5)
  return BELLS.find((b) => b.start === t)?.n ?? null
}

export function isLunch(start: string | null | undefined): boolean {
  return !!start && start.slice(0, 5) === LUNCH.start
}

export function bellByNumber(n: number) {
  return BELLS.find((b) => b.n === n) ?? null
}
