import { cookies } from 'next/headers'
import { DEFAULT_LANG, LANG_COOKIE, isLang, translate, pluralize, type Key, type Lang, type TFn } from './dict'

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value
  return isLang(v) ? v : DEFAULT_LANG
}

export async function getI18n() {
  const lang = await getLang()
  const t: TFn = (key, vars) => translate(lang, key, vars)
  const tp = (key: Key, n: number) => pluralize(lang, key, n)
  return { lang, t, tp }
}
