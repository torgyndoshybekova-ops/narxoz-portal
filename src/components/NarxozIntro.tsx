'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { ArrowLeft } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { useOnlineCount } from '@/lib/presence'

// Экран-заставка «Чистый лист»: логотип улетает в центр, белый круг закрывает портал,
// буквы NARXOZ падают по очереди, буква O становится глазом и выкатывает второй — 👀.
type Rect = { left: number; top: number; width: number; height: number }
type Phase = 'enter' | 'shown' | 'leave'

const RED = '#C41230'
const INK = '#1C1B1A'
const LETTERS = ['N', 'A', 'R', 'X', 'O', 'Z'] as const

export default function NarxozIntro({ from, onClose }: { from: Rect; onClose: () => void }) {
  const { t } = useI18n()
  const online = useOnlineCount()
  const [phase, setPhase] = useState<Phase>('enter')
  const [flying, setFlying] = useState(false) // логотип в центре
  const [eyes, setEyes] = useState(false) // второй глаз выкатился
  const [logoOn, setLogoOn] = useState(true) // картинка логотипа видна (во время полёта)
  const [blink, setBlink] = useState(false)
  const [look, setLook] = useState({ x: 0, y: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const lastMove = useRef(0)
  const reduced = useRef(false)

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const cx = from.left + from.width / 2
  const cy = from.top + from.height / 2
  const scale = Math.min(3.2, (vw * 0.55) / from.width)
  const dx = vw / 2 - cx
  const dy = vh / 2 - 40 - cy

  // ход анимации появления
  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.documentElement.classList.add('intro-open')
    const r1 = requestAnimationFrame(() => requestAnimationFrame(() => setFlying(true)))
    const t1 = setTimeout(() => {
      setPhase('shown')
      setLogoOn(false)
    }, reduced.current ? 50 : 750)
    const t2 = setTimeout(() => setEyes(true), reduced.current ? 100 : 1900)
    return () => {
      cancelAnimationFrame(r1)
      clearTimeout(t1)
      clearTimeout(t2)
      document.documentElement.classList.remove('intro-open')
    }
  }, [])

  const close = useCallback(() => {
    if (phase === 'leave') return
    // по очереди, чтобы ничего не накладывалось: глаза и буквы уходят → появляется логотип → он улетает в меню
    setPhase('leave')
    setEyes(false)
    const q = reduced.current
    setTimeout(() => setLogoOn(true), q ? 0 : 520)
    setTimeout(() => setFlying(false), q ? 0 : 860)
    setTimeout(onClose, q ? 150 : 1750)
  }, [phase, onClose])

  // Esc — назад
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [close])

  // глаза: следят за курсором, а без движения сами смотрят то влево, то вправо
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = stage.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const ex = r.left + r.width / 2
      const ey = r.top + r.height / 2
      const ax = e.clientX - ex
      const ay = e.clientY - ey
      const d = Math.hypot(ax, ay) || 1
      const k = Math.min(1, d / 260)
      lastMove.current = Date.now()
      setLook({ x: (ax / d) * k, y: (ay / d) * k })
    }
    window.addEventListener('pointermove', move)
    const seq = [{ x: -1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0.15 }]
    let i = 0
    const idle = setInterval(() => {
      if (Date.now() - lastMove.current < 2500) return
      setLook(seq[i++ % seq.length])
    }, 900)
    let bt: ReturnType<typeof setTimeout>
    const blinkLoop = () => {
      bt = setTimeout(() => {
        setBlink(true)
        setTimeout(() => setBlink(false), 140)
        blinkLoop()
      }, 2600 + Math.random() * 2800)
    }
    blinkLoop()
    return () => {
      window.removeEventListener('pointermove', move)
      clearInterval(idle)
      clearTimeout(bt)
    }
  }, [])

  const leaving = phase === 'leave'
  const open = phase !== 'leave'
  const r = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) + 20

  return createPortal(
    <div className="fixed inset-0 z-[100]" role="dialog" aria-label="Narxoz">
      {/* белый круг расходится от логотипа */}
      <div
        className="absolute inset-0"
        style={{
          background: '#FAF9F7',
          backgroundImage: 'radial-gradient(rgba(28,27,26,0.09) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          clipPath: `circle(${flying ? r : 0}px at ${cx}px ${cy}px)`,
          transition: `clip-path ${leaving ? '0.8s cubic-bezier(.55,0,.75,.35) .1s' : '0.8s cubic-bezier(.2,.7,.2,1)'}`,
        }}
      />

      {/* сам логотип летит в центр и обратно */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: from.left,
          top: from.top,
          width: from.width,
          height: from.height,
          transform: flying ? `translate(${dx}px, ${dy}px) scale(${scale})` : 'none',
          opacity: logoOn ? 1 : 0,
          transition: `transform 0.85s cubic-bezier(.45,0,.2,1), opacity ${logoOn ? '0.3s ease' : '0.3s ease .05s'}`,
        }}
      >
        <Image src="/narxoz-logo.png" alt="" width={870} height={265} className="h-full w-auto" priority />
      </div>

      {/* кнопка назад */}
      <button
        onClick={close}
        className="absolute left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-medium shadow-sm transition-all hover:-translate-x-0.5 sm:left-6 sm:top-6"
        style={{ borderColor: '#E7E4DE', color: INK, opacity: open && phase === 'shown' ? 1 : 0, transform: open && phase === 'shown' ? 'none' : 'translateY(-8px)', transition: 'opacity .4s ease, transform .4s ease' }}
      >
        <ArrowLeft size={16} /> {t('intro.back')}
      </button>

      {/* буквы и глаза */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center px-4">
        <div ref={stage} className="flex select-none items-end" style={{ fontFamily: 'var(--font-display)', color: RED, fontSize: 'clamp(54px, 13vw, 168px)', fontWeight: 700, lineHeight: 1, letterSpacing: '-0.02em' }}>
          {LETTERS.map((ch, i) => {
            const delay = 0.55 + i * 0.09
            const style = {
              opacity: phase === 'enter' ? 0 : undefined,
              animation: phase === 'enter' ? 'none' : leaving ? `intro-out .35s ease ${(LETTERS.length - i) * 0.03}s both` : `intro-drop .75s cubic-bezier(.3,1.5,.5,1) ${delay}s both`,
            }
            if (ch === 'X')
              return (
                <span key={ch} className="relative inline-block" style={style}>
                  {/* невидимая X держит ширину и линию букв, сверху — ровный контурный X как в логотипе */}
                  <span style={{ color: 'transparent' }}>X</span>
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute" style={{ left: '-0.02em', top: '0.1em', height: '1.02em', width: 'calc(100% + 0.04em)', overflow: 'visible' }}>
                    <polygon
                      points="3,1 23,1 50,41 77,1 97,1 61,50 97,99 77,99 50,59 23,99 3,99 39,50"
                      fill="none"
                      stroke={RED}
                      strokeWidth="4.5"
                      strokeLinejoin="miter"
                      vectorEffect="non-scaling-stroke"
                      style={{ strokeWidth: '0.035em' } as React.CSSProperties}
                    />
                  </svg>
                </span>
              )
            if (ch === 'O')
              return (
                <span key={ch} className="inline-flex items-end" style={style}>
                  <Eye look={look} blink={blink} open={eyes} />
                  <span
                    className="inline-flex items-end overflow-hidden"
                    style={{ maxWidth: eyes ? '1em' : 0, transition: 'max-width .7s cubic-bezier(.3,1.2,.4,1)' }}
                  >
                    <span style={{ display: 'inline-flex', transform: eyes ? 'none' : 'translateX(-60%) rotate(-200deg)', transition: 'transform .75s cubic-bezier(.3,1.2,.4,1)' }}>
                      <Eye look={look} blink={blink} open={eyes} />
                    </span>
                  </span>
                </span>
              )
            return (
              <span key={ch} className="inline-block" style={style}>
                {ch}
              </span>
            )
          })}
        </div>

        <div
          className="mt-6 text-center"
          style={{ color: INK, opacity: eyes && open ? 1 : 0, transform: eyes && open ? 'none' : 'translateY(10px)', transition: 'opacity .6s ease .3s, transform .6s ease .3s' }}
        >
          <p className="text-sm font-semibold uppercase tracking-[0.35em]" style={{ color: RED }}>Portal</p>
          <p className="mt-2 text-sm" style={{ color: '#6B6863' }}>{t('intro.caption')}</p>
          {online > 0 && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1 text-xs" style={{ borderColor: '#E7E4DE', color: '#4B4A47' }}>
              <span className="h-2 w-2 rounded-full" style={{ background: '#22c55e', boxShadow: '0 0 0 3px rgba(34,197,94,.2)' }} />
              {t('intro.online', { n: online })}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

// Глаз: красное кольцо как буква O, внутри зрачок с бликом.
function Eye({ look, blink, open }: { look: { x: number; y: number }; blink: boolean; open: boolean }) {
  const max = 0.17 // насколько зрачок может сместиться (в em)
  return (
    <span
      className="relative inline-block"
      style={{
        width: '0.78em',
        height: '0.78em',
        margin: '0 0.04em 0.02em',
        borderRadius: '50%',
        border: `0.13em solid ${RED}`,
        background: '#fff',
        transform: blink ? 'scaleY(0.12)' : 'none',
        transition: 'transform .12s ease',
      }}
    >
      <span
        className="absolute rounded-full"
        style={{
          width: '0.3em',
          height: '0.3em',
          left: '50%',
          top: '50%',
          background: INK,
          transform: `translate(calc(-50% + ${look.x * max}em), calc(-50% + ${look.y * max}em)) scale(${open ? 1 : 0})`,
          transition: 'transform .35s cubic-bezier(.3,1.4,.5,1)',
        }}
      >
        <span className="absolute rounded-full bg-white" style={{ width: '0.09em', height: '0.09em', left: '18%', top: '16%' }} />
      </span>
    </span>
  )
}
