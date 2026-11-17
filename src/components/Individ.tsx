'use client'

// Индивид — второй, секретный питомец (пиксельный, 32×32, рисунок автора проекта).
// Появляется только через пасхалку: набрать «индивид» / «individ» там, где живёт робот.
// Ходит медленно вдоль нижнего края экрана, иногда подпрыгивает; по нажатию прыгает и говорит одно: «Я — Индивид.»
// Под репликой — кнопка «Диалог»: пьеса «Робот и Индивид» (IndividPlay).
// Кадры в /individ.png: 1–4 — шаг, 5–8 — прыжок (присел, взлёт, вверху, приземлился).

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '@/lib/i18n/client'

const SCALE = 3
const SIZE = 32 * SCALE
const SPEED = 38 // пикселей в секунду: камень тяжёлый
const STEP_MS = 170 // смена кадра шага
const JUMP_MS = 720

type Mind = { x: number; tx: number; dir: 1 | -1; mode: 'walk' | 'idle' | 'jump'; until: number; jumpAt: number; last: number; frame: number; frameAt: number }

export default function Individ({ onPlay, line }: { onPlay?: () => void; line?: { text: string; id: number } | null }) {
  const { t } = useI18n()
  const body = useRef<HTMLDivElement>(null)
  const sprite = useRef<HTMLDivElement>(null)
  const [say, setSay] = useState<{ text: string; id: number } | null>(null)
  const sayN = useRef(0)
  const m = useRef<Mind>({ x: -SIZE, tx: 80, dir: 1, mode: 'walk', until: 0, jumpAt: 0, last: 0, frame: 0, frameAt: 0 })

  useEffect(() => {
    let raf = 0
    const tick = (now: number) => {
      const s = m.current
      const dt = s.last ? Math.min(now - s.last, 60) : 16
      s.last = now
      const maxX = Math.max(0, window.innerWidth - SIZE - 8)
      let y = 0
      if (s.mode === 'jump') {
        const p = (now - s.jumpAt) / JUMP_MS
        if (p >= 1) {
          s.mode = 'idle'
          s.until = now + 1200 + Math.random() * 2500
          s.frame = 0
        } else {
          // присел → взлёт → вверху → приземлился
          s.frame = p < 0.15 ? 4 : p < 0.45 ? 5 : p < 0.8 ? 6 : 7
          y = p < 0.15 ? 0 : -Math.sin(((p - 0.15) / 0.85) * Math.PI) * 40
        }
      } else if (s.mode === 'walk') {
        const d = s.tx - s.x
        if (Math.abs(d) < 2) {
          s.mode = 'idle'
          s.until = now + 2000 + Math.random() * 5000
          s.frame = 0
        } else {
          s.dir = d > 0 ? 1 : -1
          s.x += s.dir * Math.min(Math.abs(d), (SPEED * dt) / 1000)
          if (now - s.frameAt > STEP_MS) {
            s.frame = (s.frame + 1) % 4
            s.frameAt = now
          }
        }
      } else if (now > s.until) {
        // постоял — решает: прыгнуть на месте или пойти в новое место
        if (Math.random() < 0.2) {
          s.mode = 'jump'
          s.jumpAt = now
        } else {
          s.mode = 'walk'
          s.tx = 8 + Math.random() * maxX
        }
      }
      s.x = Math.min(s.x, maxX + SIZE) // окно сузили — не теряемся за краем
      if (body.current) body.current.style.transform = `translate3d(${s.x}px, ${y}px, 0)`
      if (sprite.current) {
        sprite.current.style.backgroundPosition = `${-s.frame * SIZE}px 0`
        sprite.current.style.transform = `scaleX(${s.dir})`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // реплика (и кнопка «Диалог» под ней) сама гаснет
  useEffect(() => {
    if (!say) return
    const id = setTimeout(() => setSay(null), 6000)
    return () => clearTimeout(id)
  }, [say])

  const poke = () => {
    const s = m.current
    if (s.mode !== 'jump') {
      s.mode = 'jump'
      s.jumpAt = performance.now()
    }
    sayN.current += 1
    setSay({ text: t('ind.say'), id: sayN.current })
  }

  return createPortal(
    <div ref={body} className="individ" style={{ width: SIZE, height: SIZE }}>
      {/* реплика в разговоре с роботом (в профиле, после пьесы) — без кнопки */}
      {line ? (
        <div key={`l${line.id}`} className="individ-say individ-say-talk">
          <span>{line.text}</span>
        </div>
      ) : say && (
        <div key={say.id} className="individ-say">
          <span>{say.text}</span>
          {onPlay && (
            <button
              type="button"
              className="individ-play"
              onClick={() => {
                setSay(null)
                onPlay()
              }}
            >
              ▶ {t('ind.dialog')}
            </button>
          )}
        </div>
      )}
      <button type="button" className="individ-hit" aria-label={t('ind.label')} onClick={poke}>
        <div ref={sprite} className="individ-sprite" style={{ width: SIZE, height: SIZE, backgroundSize: `${SIZE * 8}px ${SIZE}px` }} />
      </button>
    </div>,
    document.body,
  )
}
