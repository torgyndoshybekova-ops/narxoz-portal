'use client'

// QR-код, который собирается из частиц: каждый тёмный квадратик прилетает из случайной точки (красным)
// и, встав на место, темнеет. Каждые ~10 с код «пересобирается»: квадратики разлетаются и снова собираются.
// Между пересборками картинка неподвижна — её спокойно можно отсканировать. Код строит qrcode-generator.

import { useEffect, useRef } from 'react'
import qrcode from 'qrcode-generator'

const QUIET = 2 // белая рамка вокруг кода, в квадратиках
const FLY = 1100 // мс — полёт квадратика
const SPREAD = 900 // мс — разброс начала полёта
const REBUILD_EVERY = 10000 // мс — как часто пересобирать
const SCATTER = 650 // мс — разлёт перед пересборкой

type Mod = { x: number; y: number; sx: number; sy: number; d: number; r: number }

export default function QrAssemble({ text, delay = 0, size = 260 }: { text: string; delay?: number; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    const cells = n + QUIET * 2
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = size * dpr
    cv.height = size * dpr
    ctx.scale(dpr, dpr)
    const c = size / cells

    const mods: Mod[] = []
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
      if (!qr.isDark(r, col)) continue
      mods.push({ x: (col + QUIET) * c, y: (r + QUIET) * c, sx: 0, sy: 0, d: 0, r: 0 })
    }
    // откуда летят: случайная точка вокруг кода + небольшой поворот
    const shuffle = () => {
      for (const m of mods) {
        const a = Math.random() * Math.PI * 2
        const dist = size * (0.35 + Math.random() * 0.6)
        m.sx = m.x + Math.cos(a) * dist
        m.sy = m.y + Math.sin(a) * dist
        m.d = Math.random() * SPREAD
        m.r = (Math.random() - 0.5) * 2.4
      }
    }

    const still = () => {
      ctx.clearRect(0, 0, size, size)
      ctx.fillStyle = '#141414'
      for (const m of mods) ctx.fillRect(m.x, m.y, c + 0.4, c + 0.4)
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off'
    if (reduced) return void still()

    let raf = 0
    let t0 = 0
    let mode: 'build' | 'scatter' = 'build'
    const timers: ReturnType<typeof setTimeout>[] = []
    const ease = (k: number) => 1 - Math.pow(1 - k, 3)

    const frame = (now: number) => {
      if (!t0) t0 = now
      const t = now - t0
      ctx.clearRect(0, 0, size, size)
      let moving = false
      for (const m of mods) {
        // сборка: из (sx,sy) на место; разлёт: с места чуть наружу и прозрачнее
        let k = mode === 'build' ? (t - m.d) / FLY : t / SCATTER
        k = Math.max(0, Math.min(1, k))
        if (k < 1) moving = true
        const e = ease(k)
        const p = mode === 'build' ? 1 - e : e * 0.35
        const x = m.x + (m.sx - m.x) * p
        const y = m.y + (m.sy - m.y) * p
        const rot = m.r * p
        ctx.globalAlpha = mode === 'build' ? Math.min(1, 0.25 + k * 1.2) : 1 - e * 0.6
        // в полёте — красный, на месте — тёмный
        ctx.fillStyle = (mode === 'build' ? k < 0.92 : k > 0.08) ? '#C41230' : '#141414'
        if (rot) {
          ctx.save()
          ctx.translate(x + c / 2, y + c / 2)
          ctx.rotate(rot)
          ctx.fillRect(-c / 2, -c / 2, c + 0.4, c + 0.4)
          ctx.restore()
        } else ctx.fillRect(x, y, c + 0.4, c + 0.4)
      }
      ctx.globalAlpha = 1
      if (moving) raf = requestAnimationFrame(frame)
      else if (mode === 'scatter') {
        // разлетелись — тут же собираемся обратно из новых случайных точек
        mode = 'build'
        for (const m of mods) {
          const a = Math.random() * Math.PI * 2
          const dist = size * (0.2 + Math.random() * 0.45)
          m.sx = m.x + Math.cos(a) * dist
          m.sy = m.y + Math.sin(a) * dist
          m.d = Math.random() * SPREAD * 0.7
          m.r = (Math.random() - 0.5) * 2
        }
        t0 = 0
        raf = requestAnimationFrame(frame)
      } else {
        still()
        timers.push(setTimeout(rebuild, REBUILD_EVERY))
      }
    }
    const rebuild = () => {
      mode = 'scatter'
      for (const m of mods) {
        const a = Math.random() * Math.PI * 2
        m.sx = m.x + Math.cos(a) * size * 0.25
        m.sy = m.y + Math.sin(a) * size * 0.25
        m.r = (Math.random() - 0.5) * 1.6
      }
      t0 = 0
      raf = requestAnimationFrame(frame)
    }

    shuffle()
    ctx.clearRect(0, 0, size, size)
    timers.push(setTimeout(() => (raf = requestAnimationFrame(frame)), delay * 1000))
    return () => {
      cancelAnimationFrame(raf)
      timers.forEach(clearTimeout)
    }
  }, [text, delay, size])

  return <canvas ref={ref} className="pz-qr-canvas" style={{ width: size, height: size }} aria-label={text} role="img" />
}
