'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { RobotSvg } from '@/components/PortalRobot'

// Серия дней как в Duolingo: в первый заход за день — экран с огнём, роботом-талисманом,
// счётчиком «было → стало» и неделей, где загорается сегодняшний день.
// Сигнал ставит proxy.ts (cookie streak_new=<число>), когда bump_streak() засчитал новый день.

const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365]

function readCookie(): number | null {
  const m = document.cookie.match(/(?:^|; )streak_new=(\d{1,4})/)
  return m ? Number(m[1]) : null
}

export default function StreakCelebration() {
  const { t, tp } = useI18n()
  const [n, setN] = useState<number | null>(null)
  const [shown, setShown] = useState(0) // число на экране: сначала вчерашнее, потом новое
  const [lit, setLit] = useState(false) // сегодняшний день в неделе загорелся
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const v = readCookie()
    if (!v) return
    document.cookie = 'streak_new=; path=/; max-age=0; samesite=lax'
    // eslint-disable-next-line react-hooks/set-state-in-effect -- однократно показываем по сигналу из cookie
    setN(v)
    setShown(Math.max(v - 1, 0))
    const t1 = setTimeout(() => setShown(v), 900)
    const t2 = setTimeout(() => setLit(true), 1500)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [])

  useEffect(() => {
    if (n === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function close() {
    setLeaving(true)
    setTimeout(() => setN(null), 320)
  }

  if (n === null) return null

  const days = t('days').split(',')
  const today = (new Date().getDay() + 6) % 7
  const milestone = MILESTONES.includes(n)
  const next = MILESTONES.find((m) => m > n)
  const msg = n === 1 ? t('stc.first') : milestone ? t('stc.milestone', { n, u: tp('unit.day', n) }) : t(`stc.cheer${n % 4}` as 'stc.cheer0')

  return createPortal(
    <div className="stc" data-leaving={leaving || undefined} role="dialog" aria-modal="true" aria-label={t('stc.title', { n })}>
      <div className="stc-glow" aria-hidden />
      <div className="stc-sparks" aria-hidden>
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} style={{ ['--a' as string]: `${(i * 360) / 14}deg`, ['--d' as string]: `${(i % 4) * 90}ms` }} />
        ))}
      </div>

      <div className="stc-card">
        <div className="stc-stage">
          <svg className="stc-flame" viewBox="0 0 100 120" aria-hidden>
            <defs>
              <linearGradient id="stcF1" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stopColor="#C8323B" />
                <stop offset=".55" stopColor="#F97316" />
                <stop offset="1" stopColor="#FBBF24" />
              </linearGradient>
              <linearGradient id="stcF2" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stopColor="#FDBA74" />
                <stop offset="1" stopColor="#FEF3C7" />
              </linearGradient>
            </defs>
            <path className="stc-flame-out" d="M50 4C58 26 84 40 84 74c0 24-16 42-34 42S16 98 16 74c0-16 8-26 14-32 1 10 6 16 12 18C40 40 44 20 50 4z" fill="url(#stcF1)" />
            <path className="stc-flame-in" d="M50 52c6 12 18 18 18 34 0 12-8 20-18 20s-18-8-18-20c0-8 4-13 8-16 1 5 4 8 7 9-1-10 0-18 3-27z" fill="url(#stcF2)" />
          </svg>
          <div className="robo stc-robo" data-state="cheer" data-dir="l" aria-hidden>
            <span className="robo-3d"><RobotSvg /></span>
          </div>
        </div>

        <div className="stc-num" aria-live="polite">
          <span key={shown} className="stc-digit">{shown}</span>
        </div>
        <p className="stc-label">{t('stc.label', { u: tp('unit.day', n) })}</p>

        <div className="stc-week">
          {days.map((d, i) => {
            const done = i < today && i > today - n
            const isToday = i === today
            return (
              <div key={d} className="stc-day" data-today={isToday || undefined}>
                <span className="stc-dot" data-on={done || (isToday && lit) || undefined}>
                  {(done || (isToday && lit)) && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="stc-dname">{d}</span>
              </div>
            )
          })}
        </div>

        <p className="stc-msg">{msg}</p>
        {next && <p className="stc-next">{t('stc.next', { left: next - n, lu: tp('unit.day', next - n), goal: next })}</p>}

        <button type="button" className="stc-btn" onClick={close} autoFocus>
          {t('stc.continue')}
        </button>
      </div>
    </div>,
    document.body,
  )
}
