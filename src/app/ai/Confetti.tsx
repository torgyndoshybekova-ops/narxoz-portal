'use client'

import { useMemo } from 'react'

// Небольшой взрыв конфетти без библиотек. Перерисовывается, когда меняется burst.
const COLORS = ['#C41230', '#F43F5E', '#FBBF24', '#22C55E', '#3B82F6', '#ffffff']

export default function Confetti({ burst, count = 26 }: { burst: number; count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (Math.PI * 2 * i) / count + ((burst * 7 + i * 13) % 10) / 10
        const r = 110 + ((burst * 31 + i * 47) % 140)
        return {
          dx: Math.cos(a) * r,
          dy: Math.sin(a) * r - 60 + ((i * 29) % 80),
          rot: ((i * 97 + burst) % 720) - 360,
          c: COLORS[i % COLORS.length],
          d: (i % 5) * 0.03,
        }
      }),
    [burst, count],
  )
  if (!burst) return null
  return (
    <div key={burst} className="ai-confetti" aria-hidden>
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{ background: p.c, animationDelay: `${p.d}s`, ['--dx' as string]: `${p.dx}px`, ['--dy' as string]: `${p.dy}px`, ['--rot' as string]: `${p.rot}deg` }}
        />
      ))}
    </div>
  )
}
