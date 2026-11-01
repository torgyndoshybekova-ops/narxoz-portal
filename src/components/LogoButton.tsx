'use client'

import { useRef, useState } from 'react'
import Logo from './Logo'
import NarxozIntro from './NarxozIntro'

// Логотип в меню: по нажатию открывает заставку NARXOZ 👀.
export default function LogoButton({ dark = false, guide = false }: { dark?: boolean; guide?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [from, setFrom] = useState<{ left: number; top: number; width: number; height: number } | null>(null)

  function open() {
    const img = ref.current?.querySelector('img')
    const r = (img ?? ref.current)?.getBoundingClientRect()
    if (r) setFrom({ left: r.left, top: r.top, width: r.width, height: r.height })
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={open}
        aria-label="Narxoz"
        className="rounded-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
        style={{ visibility: from ? 'hidden' : 'visible' }}
      >
        <Logo dark={dark} />
      </button>
      {from && <NarxozIntro from={from} guide={guide} onClose={() => setFrom(null)} />}
    </>
  )
}
