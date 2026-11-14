import { almatyNow } from '@/lib/almatyTime'

// Чётность учебной недели — так же, как в базе (public.week_parity):
// 1-я (нечётная) неделя — та, в которую попало 1 сентября; дальше чередуются.
export type WeekType = 'every' | 'odd' | 'even'
export type Parity = 'odd' | 'even'

const DAY = 86400_000

// dateISO — дата по Алматы (YYYY-MM-DD)
export function academicWeek(dateISO: string = almatyNow().dateISO): { n: number; parity: Parity } {
  const [y, m] = dateISO.split('-').map(Number)
  const d = Date.UTC(y, m - 1, Number(dateISO.slice(8, 10)))
  const sept1 = Date.UTC(m >= 9 ? y : y - 1, 8, 1)
  const dow = (new Date(sept1).getUTCDay() + 6) % 7 // 0 = понедельник
  const monday = sept1 - dow * DAY
  const n = Math.floor((d - monday) / DAY / 7) + 1
  return { n, parity: n % 2 === 1 ? 'odd' : 'even' }
}

export function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + days * DAY).toISOString().slice(0, 10)
}

// идёт ли урок на неделе с такой чётностью (старые записи без поля — каждую неделю)
export function runsOn(weekType: string | null | undefined, parity: Parity): boolean {
  return !weekType || weekType === 'every' || weekType === parity
}
