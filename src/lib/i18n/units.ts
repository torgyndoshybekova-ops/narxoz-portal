import { LOCALES, type Lang } from './dict'

// Короткие единицы и локаль для форматирования дат/размеров вне компонентов
const UNITS = {
  ru: { min: 'мин', h: 'ч', lt: 'меньше минуты', kb: 'КБ', mb: 'МБ' },
  kk: { min: 'мин', h: 'сағ', lt: 'минуттан аз', kb: 'КБ', mb: 'МБ' },
  en: { min: 'min', h: 'h', lt: 'less than a minute', kb: 'KB', mb: 'MB' },
} as const

export const units = (lang: Lang) => UNITS[lang] ?? UNITS.ru
export const loc = (lang: Lang) => LOCALES[lang] ?? LOCALES.ru
