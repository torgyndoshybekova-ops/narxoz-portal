'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Flame, Check, Trophy, Lock } from 'lucide-react'
import StreakFlame from '@/components/StreakFlame'
import { useI18n } from '@/lib/i18n/client'

const GOALS = [3, 7, 14, 30, 60, 100]
const MILESTONES = [3, 7, 30]
const R = 40
const CIRC = 2 * Math.PI * R

// Огонёк-персонаж и неделя в стиле Duolingo; ниже — кольцо прогресса до следующей цели.
const CSS = `
@keyframes skIn{0%{opacity:0;transform:translate3d(0,8px,0)}100%{opacity:1;transform:none}}
@keyframes skPop{0%{transform:scale(.3);opacity:0}70%{transform:scale(1.18);opacity:1}100%{transform:none}}
@keyframes skShine{0%{transform:translateX(-120%)}100%{transform:translateX(220%)}}
@keyframes skPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,122,26,.45)}50%{box-shadow:0 0 0 5px rgba(255,122,26,0)}}
.sk-in{animation:skIn .45s cubic-bezier(.16,1,.3,1) both}
.sk-pop{animation:skPop .5s cubic-bezier(.3,1.6,.5,1) both}
.sk-today{animation:skPop .5s cubic-bezier(.3,1.6,.5,1) .35s both,skPulse 1.8s ease-in-out 1s infinite}
.sk-shine{animation:skShine 1.4s ease-out .6s 1 both}
.sk-ring{transition:stroke-dashoffset 1.4s cubic-bezier(.16,1,.3,1)}
@media (prefers-reduced-motion:reduce){.sk-in,.sk-pop,.sk-today,.sk-shine{animation:none!important}.sk-ring{transition:none}}
`

const noopSub = () => () => {}

export default function StreakCard({ streak, longest }: { streak: number; longest: number }) {
  const { t, tp } = useI18n()
  const DAYS = t('days').split(',')
  const plural = (n: number) => tp('unit.day', n)
  const today = useSyncExternalStore(noopSub, () => (new Date().getDay() + 6) % 7, () => null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  const goal = GOALS.find((g) => g > streak) ?? streak
  const prev = [...GOALS].reverse().find((g) => g <= streak) ?? 0
  const progress = goal === prev ? 1 : (streak - prev) / (goal - prev)
  const offset = CIRC * (1 - (ready ? progress : 0))
  const heat = Math.min(streak / 30, 1)
  const left = goal - streak

  return (
    <div
      className="relative overflow-hidden rounded-md border p-5"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <style>{CSS}</style>
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 12% 30%, rgba(255,122,26,${(0.06 + 0.14 * heat).toFixed(3)}) 0%, transparent 60%)`,
        }}
      />

      <div className="relative flex items-center gap-4">
        <div className="relative h-[92px] w-[92px] shrink-0">
          <svg className="absolute inset-0" viewBox="0 0 92 92" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
            <circle cx="46" cy="46" r={R} fill="none" stroke="var(--color-border)" strokeWidth="5" />
            <circle
              className="sk-ring"
              cx="46" cy="46" r={R}
              fill="none"
              stroke="#FF7A1A"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={offset}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center pb-1">
            <StreakFlame size={52} mood={streak > 0 ? 'happy' : 'sleep'} />
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <p className="flex items-baseline gap-1.5 font-display font-extrabold">
            <span className="sk-pop text-4xl leading-none" style={{ color: '#FF7A1A', textShadow: '0 2px 0 #D9480F' }}>{streak}</span>
            <span className="text-sm font-semibold font-sans" style={{ color: '#FF7A1A' }}>
              {plural(streak)} {t('streak.in_row')}
            </span>
          </p>
          <p className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
            <Trophy size={12} style={{ color: '#B45309' }} />
            {streak === 0 ? t('streak.start') : t('streak.record', { n: longest, u: plural(longest) })}
          </p>
          {left > 0 && (
            <p className="text-xs mt-1 font-medium text-gray-500">
              {t('streak.left', { left, lu: plural(left), goal, gu: plural(goal) })}
            </p>
          )}
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-7 gap-1.5">
        {DAYS.map((d, i) => {
          const isToday = today === i
          const done = today !== null && i <= today && i > today - streak
          const future = today !== null && i > today
          return (
            <div key={d} className="sk-in flex flex-col items-center gap-1" style={{ animationDelay: `${i * 40}ms` }}>
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full ${isToday && done ? 'sk-today' : ''}`}
                style={{
                  background: done ? 'linear-gradient(160deg, #FFB020, #FF7A1A)' : 'var(--color-bg)',
                  border: `2px solid ${done || isToday ? '#FF7A1A' : 'var(--color-border)'}`,
                  color: '#fff',
                  opacity: future ? 0.5 : 1,
                }}
              >
                {done && <Check size={14} strokeWidth={3.2} />}
              </div>
              <span
                className="text-[10px]"
                style={{ color: isToday ? '#FF7A1A' : '#9CA3AF', fontWeight: isToday ? 800 : 600 }}
              >
                {d}
              </span>
            </div>
          )
        })}
      </div>

      <div className="relative mt-4 flex items-center gap-2">
        {MILESTONES.map((m) => {
          const got = longest >= m
          return (
            <div
              key={m}
              className="relative overflow-hidden flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{
                background: got ? 'rgba(255,122,26,.12)' : 'var(--color-bg)',
                color: got ? '#EA580C' : '#9CA3AF',
                border: `1px solid ${got ? '#FF7A1A' : 'var(--color-border)'}`,
              }}
            >
              {got ? <Flame size={11} /> : <Lock size={10} />}
              {m} {plural(m)}
              {got && (
                <span
                  aria-hidden="true"
                  className="sk-shine absolute inset-y-0 left-0 w-1/2 pointer-events-none"
                  style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.7), transparent)' }}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
