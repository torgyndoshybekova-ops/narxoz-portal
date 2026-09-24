'use client'

import { useEffect, useState } from 'react'

export default function CountUp({
  value,
  duration = 900,
  delay = 0,
}: {
  value: number
  duration?: number
  delay?: number
}) {
  const [n, setN] = useState(0)

  useEffect(() => {
    let raf = 0
    const timer = setTimeout(() => {
      const start = performance.now()
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration)
        const eased = 1 - Math.pow(1 - p, 3)
        setN(Math.round(value * eased))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }, delay)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [value, duration, delay])

  return <span className="tabular-nums">{n}</span>
}
