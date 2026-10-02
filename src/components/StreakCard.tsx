'use client'

import { useEffect, useState } from 'react'
import { Flame, Check, Trophy, Lock } from 'lucide-react'

const GOALS = [3, 7, 14, 30, 60, 100]
const MILESTONES = [3, 7, 30]
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const R = 36
const CIRC = 2 * Math.PI * R

function plural(n: number): string {
  const a = n % 100
  const b = n % 10
  if (a >= 11 && a <= 14) return 'дней'
  if (b === 1) return 'день'
  if (b >= 2 && b <= 4) return 'дня'
  return 'дней'
}

const CSS = `
@keyframes skX{0%,32%{opacity:1;transform:rotate(0) scale(1)}46%,78%{opacity:0;transform:rotate(80deg) scale(.35)}92%,100%{opacity:1;transform:rotate(0) scale(1)}}
@keyframes skFire{0%,36%{opacity:0;transform:scale(.4) translateY(6px)}50%,76%{opacity:1;transform:scale(1) translateY(0)}88%,100%{opacity:0;transform:scale(.4) translateY(6px)}}
@keyframes skFlick{0%,100%{transform:scale(1,1) rotate(-2deg)}25%{transform:scale(1.06,.95) rotate(2deg)}50%{transform:scale(.96,1.07) rotate(-1deg)}75%{transform:scale(1.04,.97) rotate(2deg)}}
@keyframes skToday{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.18);opacity:.7}}
@keyframes skShine{0%{transform:translateX(-120%)}100%{transform:translateX(220%)}}
@keyframes skIn{0%{opacity:0;transform:translate3d(0,8px,0)}100%{opacity:1;transform:translate3d(0,0,0)}}
.sk-x{animation:skX 7s ease-in-out infinite}
.sk-fire{opacity:0;animation:skFire 7s ease-in-out infinite}
.sk-flick{animation:skFlick .5s ease-in-out infinite;transform-origin:50% 90%}
.sk-today{animation:skToday 1.8s ease-in-out infinite}
.sk-shine{animation:skShine 1.4s ease-out .6s 1 both}
.sk-in{animation:skIn .45s cubic-bezier(.16,1,.3,1) both}
.sk-ring{transition:stroke-dashoffset 1.4s cubic-bezier(.16,1,.3,1)}
@media (prefers-reduced-motion:reduce){
.sk-x,.sk-fire,.sk-flick,.sk-today,.sk-shine,.sk-in{animation:none!important}
.sk-x{opacity:1}.sk-fire{opacity:0}.sk-ring{transition:none}
}
`

export default function StreakCard({ streak, longest }: { streak: number; longest: number }) {
  const [today, setToday] = useState<number | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setToday((new Date().getDay() + 6) % 7)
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
          background: `radial-gradient(circle at 12% 30%, rgba(200,50,59,${(0.05 + 0.13 * heat).toFixed(3)}) 0%, transparent 60%)`,
        }}
      />

      <div className="relative flex items-center gap-4">
        <div className="relative h-20 w-20 shrink-0">
          <svg className="absolute inset-0" viewBox="0 0 80 80" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
            <circle cx="40" cy="40" r={R} fill="none" stroke="var(--color-border)" strokeWidth="4" />
            <circle
              className="sk-ring"
              cx="40" cy="40" r={R}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={offset}
            />
          </svg>
          <div
            className="absolute inset-0 m-auto h-14 w-14 rounded-full flex items-center justify-center overflow-hidden"
            style={{ background: 'var(--color-primary)', color: '#fff' }}
          >
            <span className="sk-x absolute font-display font-bold text-2xl">X</span>
            <span className="sk-fire absolute flex items-center justify-center">
              <span className="sk-flick flex">
                <Flame size={30} fill="#ffd9a0" stroke="#fff" strokeWidth={1.8} />
              </span>
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1.5 font-display text-xl font-bold">
            {streak}
            <Flame size={18} style={{ color: 'var(--color-primary)' }} />
            <span className="text-sm font-medium text-gray-500 font-sans">
              {plural(streak)} подряд
            </span>
          </p>
          <p className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
            <Trophy size={12} style={{ color: '#B45309' }} />
            {streak === 0 ? 'Заходите каждый день, чтобы начать серию' : `Рекорд: ${longest} ${plural(longest)}`}
          </p>
          {left > 0 && (
            <p className="text-xs mt-1 font-medium" style={{ color: 'var(--color-primary)' }}>
              Ещё {left} {plural(left)} до серии в {goal} {plural(goal)}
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
                className={`flex h-7 w-7 items-center justify-center rounded-full ${isToday ? 'sk-today' : ''}`}
                style={{
                  background: done ? 'var(--color-primary)' : 'var(--color-bg)',
                  border: `1.5px solid ${done ? 'var(--color-primary)' : isToday ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  color: '#fff',
                  opacity: future ? 0.5 : 1,
                }}
              >
                {done && <Check size={13} strokeWidth={3} />}
              </div>
              <span
                className="text-[10px]"
                style={{ color: isToday ? 'var(--color-primary)' : '#9CA3AF', fontWeight: isToday ? 700 : 500 }}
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
                background: got ? 'var(--tint-red)' : 'var(--color-bg)',
                color: got ? 'var(--color-primary)' : '#9CA3AF',
                border: `1px solid ${got ? 'var(--color-primary)' : 'var(--color-border)'}`,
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
