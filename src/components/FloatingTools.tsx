'use client'

import { useEffect, useRef, useState } from 'react'
import ThemeToggle from './ThemeToggle'
import AnimationToggle from './AnimationToggle'
import RobotGuard from './RobotGuard'
import { useI18n } from '@/lib/i18n/client'

const KEY = 'portal-tools-pos'
const MARGIN = 8
const SIZE = { w: 40, h: 88 } // две кнопки по 40 + зазор 8

type Pos = { side: 'left' | 'right'; y: number } // y — доля высоты экрана (0..1) для верхнего края

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// Кнопки «анимация» и «тема» в одной плашке, которую можно перетащить пальцем или мышью куда удобно.
// Отпустили — плашка прилипает к ближайшему краю; место запоминается в браузере.
export default function FloatingTools() {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<Pos | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const justDragged = useRef(false)
  // пока обиженный робот стоит перед кнопкой — плашку нельзя ни сдвинуть, ни нажать (иначе в нём нет смысла)
  const [guarded, setGuarded] = useState(false)
  useEffect(() => {
    const f = (e: Event) => setGuarded(!!(e as CustomEvent<boolean>).detail)
    window.addEventListener('robo-guard', f)
    return () => window.removeEventListener('robo-guard', f)
  }, [])
  const pokeGuard = () => window.dispatchEvent(new Event('robo-guard-poke')) // робот отвечает «Эй!»

  useEffect(() => {
    let p: Pos = { side: 'right', y: 0 }
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (v && (v.side === 'left' || v.side === 'right') && typeof v.y === 'number') p = v
      else p = { side: 'right', y: (window.innerHeight - 84 - SIZE.h) / window.innerHeight }
    } catch {
      p = { side: 'right', y: (window.innerHeight - 84 - SIZE.h) / window.innerHeight }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPos(p)
  }, [])

  // после поворота экрана плашка остаётся в пределах окна
  const [, force] = useState(0)
  useEffect(() => {
    const r = () => force((n) => n + 1)
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])

  // слушаем движение на всём окне: мышь может быстро «соскочить» с плашки
  function down(e: React.PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (guarded) {
      e.preventDefault()
      pokeGuard()
      return
    }
    const r = box.current!.getBoundingClientRect()
    const s = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false, last: null as { x: number; y: number } | null }
    const id = e.pointerId
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      const dx = ev.clientX - s.sx
      const dy = ev.clientY - s.sy
      if (!s.moved && Math.hypot(dx, dy) < 6) return // это ещё нажатие, а не перетаскивание
      s.moved = true
      s.last = {
        x: clamp(s.ox + dx, MARGIN, window.innerWidth - SIZE.w - MARGIN),
        y: clamp(s.oy + dy, MARGIN, window.innerHeight - SIZE.h - MARGIN),
      }
      setDrag(s.last)
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!s.moved || !s.last) return
      justDragged.current = true // клик после перетаскивания не должен переключать кнопку
      setTimeout(() => (justDragged.current = false), 0)
      const p: Pos = { side: s.last.x + SIZE.w / 2 < window.innerWidth / 2 ? 'left' : 'right', y: s.last.y / window.innerHeight }
      setPos(p)
      setDrag(null)
      try {
        localStorage.setItem(KEY, JSON.stringify(p))
      } catch {}
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  if (!pos) return null
  const vw = typeof window !== 'undefined' ? window.innerWidth : 400
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const top = drag ? drag.y : clamp(pos.y * vh, MARGIN, vh - SIZE.h - MARGIN)
  const left = drag ? drag.x : pos.side === 'left' ? MARGIN + 8 : vw - SIZE.w - MARGIN - 8

  return (
    <>
    <div
      ref={box}
      className={`floating-tools no-print${drag ? ' is-dragging' : ''}${guarded ? ' is-guarded' : ''}`}
      title={t('tools.drag')}
      onPointerDown={down}
      aria-disabled={guarded || undefined}
      onClickCapture={(e) => {
        if (justDragged.current || guarded) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      style={{ position: 'fixed', zIndex: 60, left, top, width: SIZE.w, display: 'flex', flexDirection: 'column', gap: 8, touchAction: 'none' }}
    >
      <AnimationToggle />
      <ThemeToggle />
    </div>
      <RobotGuard />
    </>
  )
}
