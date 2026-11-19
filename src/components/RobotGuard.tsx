'use client'

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/lib/i18n/client'
import { RobotSvg } from '@/components/PortalRobot'

// Пасхалка: выключили анимации и снова включили — робот обижается. Прибегает к кнопке,
// встаёт перед ней, раскинув руки («Не выключай меня!»), злится, потом успокаивается и уходит.
const W = 84
const H = 112

type Phase = 'run' | 'angry' | 'hey' | 'calm' | 'leave'

export default function RobotGuard() {
  const { t } = useI18n()
  const [g, setG] = useState<{ x: number; y: number; from: number; side: 'l' | 'r'; phase: Phase; ms: number } | null>(null)
  const [say, setSay] = useState<string | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const wasOff = useRef(false)

  useEffect(() => {
    const read = () => {
      try {
        return localStorage.getItem('portal-anim') === 'off'
      } catch {
        return false
      }
    }
    wasOff.current = read()
    const onChange = () => {
      const off = read()
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (wasOff.current && !off && !reduced) start()
      if (off) stop()
      wasOff.current = off
    }
    window.addEventListener('portal-anim-change', onChange)
    return () => {
      window.removeEventListener('portal-anim-change', onChange)
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signal = (onScreen: boolean) => window.dispatchEvent(new CustomEvent('robo-guard', { detail: onScreen }))
  function stop() {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setG(null)
    setSay(null)
    signal(false)
  }
  const later = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms))

  function start() {
    stop()
    const btn = document.querySelector('.floating-tools .anim-toggle') as HTMLElement | null
    if (!btn) return
    const b = btn.getBoundingClientRect()
    const right = b.left + b.width / 2 > window.innerWidth / 2
    // встаёт прямо перед кнопкой: корпус закрывает её
    const x = Math.round(b.left + b.width / 2 - W / 2 + (right ? -6 : 6))
    const y = Math.round(b.top + b.height / 2 - H * 0.66)
    const from = right ? window.innerWidth + 30 : -W - 30
    signal(true) // робот на главной уступает место
    setG({ x: from, y, from, side: right ? 'l' : 'r', phase: 'run', ms: 0 })
    later(40, () => setG((v) => (v ? { ...v, x, ms: 900 } : v)))
    later(950, () => {
      setG((v) => (v ? { ...v, phase: 'angry' } : v))
      setSay(t('robo.angry1'))
    })
    later(3600, () => setSay(t('robo.angry2')))
    later(6800, () => {
      setG((v) => (v ? { ...v, phase: 'calm' } : v))
      setSay(t('robo.calm'))
    })
    later(9000, () => {
      setSay(null)
      setG((v) => (v ? { ...v, phase: 'leave', x: v.from, ms: 1300, side: v.side === 'l' ? 'r' : 'l' } : v))
    })
    later(10400, () => {
      setG(null)
      signal(false)
    })
  }

  // тыкнули в робота, пока он охраняет кнопку
  function poke() {
    if (!g || (g.phase !== 'angry' && g.phase !== 'hey')) return
    setG({ ...g, phase: 'hey' })
    setSay(t('robo.hey'))
    later(900, () => setG((v) => (v && v.phase === 'hey' ? { ...v, phase: 'angry' } : v)))
  }

  // пытаются сдвинуть или нажать кнопки, пока он их закрывает, — тоже «Эй!»
  const pokeRef = useRef(poke)
  useEffect(() => {
    pokeRef.current = poke
  })
  useEffect(() => {
    const f = () => pokeRef.current()
    window.addEventListener('robo-guard-poke', f)
    return () => window.removeEventListener('robo-guard-poke', f)
  }, [])

  if (!g) return null
  const state = g.phase === 'run' || g.phase === 'leave' ? 'walk' : g.phase === 'calm' ? 'peek' : g.phase
  return (
    <div
      className="robo robo-guard"
      data-state={state}
      data-dir={g.side}
      style={{ left: 0, top: g.y, transform: `translate3d(${g.x}px,0,0)`, transition: g.ms ? `transform ${g.ms}ms cubic-bezier(.3,.7,.4,1)` : 'none' }}
    >
      <button type="button" className="robo-hit" onClick={poke} aria-label={t('robo.label')}>
        <span className="robo-3d">
          <RobotSvg />
        </span>
      </button>
      {say && (
        <span key={say} className="robo-guard-say" data-side={g.side}>
          {say}
        </span>
      )}
    </div>
  )
}
