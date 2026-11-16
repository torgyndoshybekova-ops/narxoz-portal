'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { RobotSvg } from '@/components/PortalRobot'
import StreakFlame from '@/components/StreakFlame'

// Серия дней как в Duolingo: в первый заход за день огонёк-персонаж вспыхивает и радуется,
// число «перещёлкивается» со вчерашнего на сегодняшнее, кружок сегодняшнего дня заливается.
// Вся последовательность — на CSS (globals.css, блок «Серия дней — экран-праздник»).
// Сигнал ставит proxy.ts (cookie streak_new=<число>), когда bump_streak() засчитал новый день.

const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365]

function readCookie(): number | null {
  const m = document.cookie.match(/(?:^|; )streak_new=(\d{1,4})/)
  return m ? Number(m[1]) : null
}

export default function StreakCelebration() {
  const { t, tp } = useI18n()
  const [n, setN] = useState<number | null>(null)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const v = readCookie()
    if (!v) return
    document.cookie = 'streak_new=; path=/; max-age=0; samesite=lax'
    // eslint-disable-next-line react-hooks/set-state-in-effect -- однократно показываем по сигналу из cookie
    setN(v)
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
      <div className="stc-card">
        <div className="stc-stage">
          <StreakFlame size={128} mood="cheer" ignite delay={0.2} />
          <div className="robo stc-robo" data-state="cheer" data-dir="l" aria-hidden>
            <span className="robo-3d"><RobotSvg /></span>
          </div>
        </div>

        {/* счётчик: вчерашнее число уезжает, сегодняшнее выпрыгивает со вспышкой */}
        <div className="stc-num">
          <span className="stc-ring" aria-hidden />
          <span className="stc-sparks" aria-hidden>
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ ['--a' as string]: `${(i * 360) / 14}deg`, ['--d' as string]: `${(i % 4) * 60}ms` }} />
            ))}
          </span>
          <span className="stc-old" aria-hidden>{Math.max(n - 1, 0)}</span>
          <span className="stc-new">{n}</span>
        </div>
        <p className="stc-label">{t('stc.label', { u: tp('unit.day', n) })}</p>

        {/* последние 7 дней, сегодня — справа: серия видна целиком, даже если началась на прошлой неделе */}
        <div className="stc-week">
          {Array.from({ length: 7 }, (_, k) => {
            const d = days[(today - 6 + k + 7) % 7]
            const isToday = k === 6
            const done = !isToday && k >= 7 - n
            return (
              <div key={k} className="stc-day" data-today={isToday || undefined}>
                <span className="stc-dot" data-on={done || undefined}>
                  {isToday && <span className="stc-fill" />}
                  {(done || isToday) && <Check size={15} strokeWidth={3.2} className={isToday ? 'stc-check' : undefined} />}
                </span>
                <span className="stc-dname">{d}</span>
              </div>
            )
          })}
        </div>

        <p className="stc-msg">{msg}</p>
        {next && <p className="stc-next">{t('stc.next', { left: next - n, lu: tp('unit.day', next - n), goal: next })}</p>}

        {/* без autoFocus: иначе на телефоне вокруг кнопки рисуется рамка фокуса; Enter/Esc и так закрывают */}
        <button type="button" className="stc-btn" onClick={close}>
          {t('stc.continue')}
        </button>
      </div>
    </div>,
    document.body,
  )
}
