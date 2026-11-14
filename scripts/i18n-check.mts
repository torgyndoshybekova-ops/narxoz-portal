// Проверка переводов ru/kk/en: пустые строки, разные {плейсхолдеры},
// «школьные» слова (класс/сынып) и «ИИ» в казахском тексте.
// Запуск: npx tsx scripts/i18n-check.mts   (код выхода 1 — есть проблемы)
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck — скрипт запускается через tsx, в сборку Next не входит
import { DICTS } from '../src/lib/i18n/dict.ts'
import { EXTRA } from '../src/lib/i18n/extra/index.ts'

const all: Record<string, string[]> = {}
for (const k of Object.keys(DICTS.ru)) all[k] = [DICTS.ru[k], DICTS.kk[k], DICTS.en[k]].map((x) => String(x ?? ''))
for (const [k, v] of Object.entries(EXTRA)) all[k] = (v as string[]).map(String)

// Ключи, где разные плейсхолдеры допустимы (в kk другое склонение)
const PH_OK = new Set(['stc.label', 'insight.abs', 'insight.t_abs'])
const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join(',')
const issues: string[] = []
for (const [k, [ru, kk, en]] of Object.entries(all)) {
  ;[ru, kk, en].forEach((s, i) => { if (!s.trim()) issues.push(`${k}: пусто (${['ru', 'kk', 'en'][i]})`) })
  if (!PH_OK.has(k) && (ph(ru) !== ph(kk) || ph(ru) !== ph(en))) issues.push(`${k}: плейсхолдеры ${ph(ru)} | ${ph(kk)} | ${ph(en)}`)
  // «после 9/11 класса» — школьный класс до колледжа, это правильно
  const school = (x: string) => x.replace(/(9|11)[\s-]*(класс[а-яё]*|кл\.|сынып[а-яәғқңөұүһі]*)/gi, '')
  if (/(^|[^а-яё-])класс(у|а|ом|е|ный|ного)?([^а-яё]|$)/i.test(school(ru))) issues.push(`${k}: ru «класс» — в колледже «группа»?`)
  if (/(^|[^а-яёәғқңөұүһі])сынып/i.test(school(kk)) && !/шеберлік сынып/i.test(kk)) issues.push(`${k}: kk «сынып» — в колледже «топ»?`)
  if (/(^|[^А-ЯЁа-яёӘәҒғҚқҢңӨөҰұҮүҺһІі])ИИ/.test(kk)) issues.push(`${k}: kk «ИИ» → «ЖИ»`)
}
console.log(`Ключей: ${Object.keys(all).length}. Проблем: ${issues.length}`)
issues.forEach((x) => console.log(' • ' + x))
process.exit(issues.length ? 1 : 0)
