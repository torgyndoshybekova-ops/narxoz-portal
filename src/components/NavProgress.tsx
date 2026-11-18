'use client'

// Полоска загрузки сверху экрана: появляется сразу после нажатия на ссылку внутри портала,
// медленно ползёт к ~90 %, пока сервер готовит страницу, и «дозаполняется», когда она открылась.
// Работает и для обычных ссылок (полная загрузка — новая страница просто сменит старую),
// и для переходов без перезагрузки (Next Link, router.push). Свой код может запустить её событием
// window.dispatchEvent(new Event('nav-start')).

import { useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

const SAFETY_MS = 15000 // если страница так и не сменилась (ошибка сети и т.п.) — убираем полоску

export default function NavProgress() {
  const bar = useRef<HTMLDivElement>(null)
  const ctl = useRef<{ start: () => void; done: () => void } | null>(null)
  const pathname = usePathname()
  const search = useSearchParams().toString()

  useEffect(() => {
    let p = 0
    let tick: ReturnType<typeof setInterval> | undefined
    let safety: ReturnType<typeof setTimeout> | undefined
    let hide: ReturnType<typeof setTimeout> | undefined
    const set = (v: number) => {
      if (bar.current) bar.current.style.width = `${v * 100}%`
    }
    const start = () => {
      if (tick || !bar.current) return
      clearTimeout(hide)
      p = 0.12
      bar.current.dataset.on = '1'
      set(p)
      // каждый шаг — меньше предыдущего: полоска движется, но не доходит до конца сама
      tick = setInterval(() => {
        p += (0.9 - p) * 0.07
        set(p)
      }, 200)
      safety = setTimeout(() => done(), SAFETY_MS)
    }
    const done = () => {
      if (!tick) return
      clearInterval(tick)
      clearTimeout(safety)
      tick = undefined
      set(1)
      hide = setTimeout(() => {
        if (!bar.current) return
        delete bar.current.dataset.on
        hide = setTimeout(() => set(0), 300)
      }, 250)
    }
    ctl.current = { start, done }

    // нажали на ссылку: только своя страница, без новой вкладки и без «#якоря» на этой же странице
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin) return
      if (url.pathname === location.pathname && url.search === location.search) return
      start()
    }
    // обычная ссылка (не переход Next без перезагрузки): Safari на iPhone перестаёт рисовать страницу,
    // как только начался переход, — полоска и крутилка в меню не успевают появиться. Поэтому такой переход
    // откладываем на пару кадров (~70 мс): сначала индикатор на экране, потом загрузка.
    // Ссылки Next (Link) сами отменяют обычный переход — их не трогаем (defaultPrevented).
    const onNative = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin) return
      if (url.pathname === location.pathname && url.search === location.search) return
      e.preventDefault()
      start()
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => location.assign(url.href), 40)))
    }
    const onStart = () => start()
    // вернулись «назад» и браузер достал страницу из памяти — полоски быть не должно
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) done()
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('click', onNative) // после всех обработчиков страницы
    window.addEventListener('nav-start', onStart)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('click', onNative)
      window.removeEventListener('nav-start', onStart)
      window.removeEventListener('pageshow', onShow)
      clearInterval(tick)
      clearTimeout(safety)
      clearTimeout(hide)
    }
  }, [])

  // адрес сменился — страница открылась
  useEffect(() => {
    ctl.current?.done()
  }, [pathname, search])

  return <div ref={bar} className="nav-progress no-print" aria-hidden />
}
