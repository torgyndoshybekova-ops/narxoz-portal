'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Logo from './Logo'
import NarxozIntro from './NarxozIntro'
import { playSplash } from './SplashIntro'
import LogoRobotHint from './LogoRobotHint'
import { shatterTo } from '@/lib/shatter'

// Логотип в меню: по нажатию открывает заставку NARXOZ 👀, тройное нажатие — заставку NC (пасхалка),
// пять нажатий — презентацию /present: экран рассыпается на пиксели и цифры (lib/shatter).
// После нажатия ждём следующее: до третьего — 0,42 с, после третьего — 0,55 с (не будет ли пятого).
// Раньше ждали 0,26 с — при обычном темпе нажатий счёт обрывался и вместо презентации открывалось окно логотипа.

const GAP = 420 // мс — ждём следующее нажатие (1–2 нажатия)
const GAP_LONG = 550 // мс — после третьего: вдруг будет пять

export default function LogoButton({ dark = false, guide = false }: { dark?: boolean; guide?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [from, setFrom] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [clicked, setClicked] = useState(false)
  const clicks = useRef<{ n: number; t: ReturnType<typeof setTimeout> | null }>({ n: 0, t: null })
  const router = useRouter()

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
    if (c.n >= 5) {
      c.n = 0
      const r = (ref.current?.querySelector('img') ?? ref.current)?.getBoundingClientRect()
      shatterTo(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 }, () => router.push('/present'))
      return
    }
    if (c.n >= 3) {
      // ждём чуть дольше: вдруг это не три, а пять нажатий
      c.t = setTimeout(() => {
        c.n = 0
        playSplash({ kind: 'full' })
      }, GAP_LONG)
      return
    }
    c.t = setTimeout(() => {
      c.n = 0
      open()
    }, GAP)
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
