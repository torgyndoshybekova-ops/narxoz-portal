import { LOCALES, type Lang } from './dict'

// Короткие единицы и локаль для форматирования дат/размеров вне компонентов
const UNITS = {
  ru: { min: 'мин', h: 'ч', lt: 'меньше минуты', kb: 'КБ', mb: 'МБ' },
  kk: { min: 'мин', h: 'сағ', lt: 'минуттан аз', kb: 'КБ', mb: 'МБ' },
  en: { min: 'min', h: 'h', lt: 'less than a minute', kb: 'KB', mb: 'MB' },
} as const

export const units = (lang: Lang) => UNITS[lang] ?? UNITS.ru
export const loc = (lang: Lang) => LOCALES[lang] ?? LOCALES.ru

// Детерминированное форматирование (одинаково на сервере и в браузере — без расхождений ICU между окружениями)
const p2 = (n: number) => String(n).padStart(2, '0')
const MONTHS_LONG = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  kk: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
} as const

/** ДД.ММ из строки YYYY-MM-DD или ISO */
export function fmtDM(iso: string): string {
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}`
}

/** ЧЧ:ММ в локальном времени браузера */
export function fmtHM(iso: string): string {
  const d = new Date(iso)
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/** «13 октября» / «13 қазан» / «13 October» */
export function fmtDayMonth(d: Date, lang: Lang): string {
  const m = (MONTHS_LONG[lang] ?? MONTHS_LONG.ru)[d.getMonth()]
  return lang === 'kk' ? `${d.getDate()} ${m}` : `${d.getDate()} ${m}`
}
