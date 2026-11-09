'use client'

import { useRef, useState } from 'react'
import Logo from './Logo'
import NarxozIntro from './NarxozIntro'
import { playSplash } from './SplashIntro'
import LogoRobotHint from './LogoRobotHint'

// Логотип в меню: по нажатию открывает заставку NARXOZ 👀, а тройное нажатие — заставку NC (пасхалка).
// Одиночный клик ждёт ~0,26 с, не последуют ли ещё два.
export default function LogoButton({ dark = false, guide = false }: { dark?: boolean; guide?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [from, setFrom] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [clicked, setClicked] = useState(false)
  const clicks = useRef<{ n: number; t: ReturnType<typeof setTimeout> | null }>({ n: 0, t: null })

  function open() {
    const img = ref.current?.querySelector('img')
    const r = (img ?? ref.current)?.getBoundingClientRect()
    setClicked(true)
    if (r) setFrom({ left: r.left, top: r.top, width: r.width, height: r.height })
  }

  function onClick() {
    const c = clicks.current
    c.n += 1
    if (c.t) clearTimeout(c.t)
    if (c.n >= 3) {
      c.n = 0
      playSplash({ kind: 'full' })
      return
    }
    c.t = setTimeout(() => {
      c.n = 0
      open()
    }, 260)
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-label="Narxoz"
        className={`${guide ? 'relative z-[41] ' : ''}rounded-lg transition-transform hover:scale-[1.03] active:scale-[0.98]`}
        style={{ visibility: from ? 'hidden' : 'visible' }}
      >
        <Logo dark={dark} />
      </button>
      {/* на входе/регистрации робот без слов показывает «нажми на логотип» */}
      {guide && <LogoRobotHint target={ref} opened={!!from} clicked={clicked} />}
      {from && <NarxozIntro from={from} guide={guide} onClose={() => setFrom(null)} />}
    </>
  )
}
