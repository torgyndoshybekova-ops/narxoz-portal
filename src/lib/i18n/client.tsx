'use client'

import { createContext, useContext, useMemo, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { LANG_COOKIE, translate, pluralize, type Key, type Lang, type TFn } from './dict'

type Ctx = {
  lang: Lang
  t: TFn
  tp: (key: Key, n: number) => string
  setLang: (l: Lang) => void
}

const I18nContext = createContext<Ctx | null>(null)

export function LangProvider({ lang: initial, children }: { lang: Lang; children: React.ReactNode }) {
  const router = useRouter()
  const [lang, setLangState] = useState<Lang>(initial)

  // если сервер прислал другой язык (после router.refresh) — синхронизируемся
  const [prevInitial, setPrevInitial] = useState<Lang>(initial)
  if (prevInitial !== initial) {
    setPrevInitial(initial)
    setLangState(initial)
  }

  const setLang = useCallback(
    (next: Lang) => {
      if (next === lang) return
      document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`
      document.documentElement.lang = next
      // короткая анимация смены языка (только прозрачность)
      const body = document.body
      body.classList.add('lang-swap')
      setTimeout(() => body.classList.remove('lang-swap'), 500)
      setLangState(next)
      router.refresh()
    },
    [lang, router]
  )

  const value = useMemo<Ctx>(
    () => ({
      lang,
      t: (key, vars) => translate(lang, key, vars),
      tp: (key, n) => pluralize(lang, key, n),
      setLang,
    }),
    [lang, setLang]
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): Ctx {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n должен использоваться внутри LangProvider')
  return ctx
}
