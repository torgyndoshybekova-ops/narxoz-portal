'use client'

import { useIsClient } from '@/lib/useIsClient'
import { useEffect, useRef, useState, type CSSProperties, useSyncExternalStore } from 'react'
import { darken, hexToRgb, lighten, rgbToHex, rgba, type BackgroundType } from '@/lib/background'
import { P_N, P_A, P_R, P_X, P_O, P_Z } from '@/lib/brandLogo'

export type { BackgroundType } from '@/lib/background'

interface PortalBackgroundProps {
  type?: BackgroundType
  // цвет сцены с логотипом; по умолчанию фирменный красный, у пресета «изумруд» зелёный
  accent?: string | null
}

// ---------- Логотип NARXOZ (векторная перерисовка, viewBox 0 0 870 250) ----------
const BRAND = 'var(--ac)'

// Область X в логотипе: x 430..620, y 8..241 -> центр (525, 124.5)
const X_VIEWBOX = '430 8 190 233'
const SLOT_LEFT = '60.34%'
const SLOT_TOP = '49.8%'

// [left %, top %, глубина, поворот при слиянии (кратен 360, чтобы X села ровно)]
const ARMY: [number, number, 1 | 2 | 3, number][] = [
  [14, 18, 1, 360], [50, 12, 2, -360], [86, 22, 1, -360],
  [10, 50, 3, -720], [90, 54, 3, 720],
  [22, 84, 2, 360], [52, 86, 3, -720], [84, 80, 1, 360],
]

// =====================================================================
//  ТАЙМЛАЙН (в секундах). Всё остальное считается от этих чисел.
// =====================================================================
const GATHER_START = 26 // армия начинает лететь к логотипу (до этого свободно плавает)
const GATHER_END = 39 // первая X долетает; сбор длится GATHER_END - GATHER_START секунд
const ARRIVAL_GAP = 0.5 // пауза между прилётами соседних X
const SUNRISE_END = 14 // название поднялось полностью
const DISSOLVE = 0.8 // за сколько секунд X растворяется при касании

const LAST_ARRIVAL = GATHER_END + (ARMY.length - 1) * ARRIVAL_GAP
const FLASH = LAST_ARRIVAL + 0.9 // момент вспышки
const HOLD_END = FLASH + 6 // логотип начинает гаснуть
const OUT_END = FLASH + 9 // логотип погас
const CYCLE = Math.ceil(FLASH + 10.6) // длина всего цикла
const FLAT = GATHER_START + (GATHER_END - GATHER_START) * 0.6 // к этому моменту X выравниваются

const t = (s: number) => `${((s / CYCLE) * 100).toFixed(3)}%`

// ---------- Плавание X: [x, y, z, rotX, rotY, rotZ, scale] ----------
const FLOAT: number[][][] = [
  [[0, 0, -180, 22, -28, 0, 0.9], [60, -80, 140, -22, 32, 30, 1.25], [-50, 50, -120, 18, -20, -15, 0.95], [30, -40, 100, -14, 20, 20, 1.15]],
  [[0, 0, 120, -18, 22, 0, 1.15], [-80, 70, -200, 28, -38, -25, 0.8], [50, -60, 80, -12, 26, 18, 1.1], [-30, 40, -140, 20, -24, -20, 0.9]],
  [[0, 0, -100, 12, 18, 0, 0.95], [90, 90, 90, -32, -22, 45, 1.3], [-60, -40, -150, 22, 28, -30, 0.85], [40, 30, 70, -18, -16, 25, 1.2]],
]

function floatCss(): string {
  const idx = [0, 1, 2, 3, 1]
  const frac = [0, 0.2, 0.4, 0.6, 0.8]
  const ident =
    'perspective(1200px) translate3d(0,0,0) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1)'
  return FLOAT.map((states, d) => {
    let s = `@keyframes floatDepth${d + 1}{`
    idx.forEach((si, k) => {
      const [x, y, z, rx, ry, rz, sc] = states[si]
      s += `${t(FLAT * frac[k])}{transform:perspective(1200px) translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${sc})}`
    })
    s += `${t(FLAT)},100%{transform:${ident}}}`
    return s
  }).join('')
}

// ---------- Полёт армии по дуге с разгоном; на касании каждая X растворяется ----------
const GATHER_STEPS = 20

function gatherCss(): string {
  let css =
    '@keyframes armyGather{' +
    '0%{opacity:0;transform:translate3d(0,0,0) scale(1) rotate(0deg)}' +
    `${t(3)}{opacity:var(--o)}` +
    `${t(GATHER_START)}{opacity:var(--o);transform:translate3d(0,0,0) scale(1) rotate(0deg)}`
  for (let i = 1; i <= GATHER_STEPS; i++) {
    const u = i / GATHER_STEPS
    const f = Math.pow(u, 1.8) // мягкий разгон
    const r = u * u * (3 - 2 * u) // плавное вращение
    const w = 2 * f * (1 - f) // изгиб дуги
    css +=
      `${t(GATHER_START + (GATHER_END - GATHER_START) * u)}{` +
      `opacity:calc(var(--o) + (1 - var(--o)) * ${u.toFixed(4)});` +
      `transform:translate3d(calc(var(--tx) * ${f.toFixed(4)} + var(--px) * ${w.toFixed(4)}), calc(var(--ty) * ${f.toFixed(4)} + var(--py) * ${w.toFixed(4)}), 0) ` +
      `scale(calc(1 + (var(--ts) - 1) * ${f.toFixed(4)})) rotate(calc(var(--spin) * ${r.toFixed(4)} * 1deg));` +
      `}`
  }
  const end =
    'opacity:0;transform:translate3d(var(--tx),var(--ty),0) scale(calc(var(--ts) * 0.8)) rotate(calc(var(--spin) * 1deg))'
  css += `${t(GATHER_END + DISSOLVE)}{${end}}100%{${end}}}`
  return css
}

// ---------- Рассвет, логотип, вспышка, красная волна ----------
function timelineCss(): string {
  const Z = 'var(--glow-zero)'
  return (
    // Название просто проявляется в начале цикла
    `@keyframes logoRise{` +
    `0%{opacity:0;animation-timing-function:ease-in-out}` +
    `${t(12)}{opacity:1}` +
    `${t(HOLD_END)}{opacity:1}` +
    `${t(OUT_END)},100%{opacity:0}}` +
    // Бледный контур места для X
    `@keyframes logoGhost{` +
    `0%,${t(SUNRISE_END - 3)}{opacity:0}` +
    `${t(SUNRISE_END + 2)}{opacity:0.45}` +
    `${t(GATHER_END)}{opacity:0.8}` +
    `${t(LAST_ARRIVAL)},${t(FLASH - 0.1)}{opacity:0.9}` +
    `${t(FLASH + 0.4)},100%{opacity:0}}` +
    // Заряд: X наполняется красным по мере прилётов
    `@keyframes logoFill{` +
    `0%,${t(GATHER_END - 1)}{opacity:0;fill:var(--ac)}` +
    `${t(LAST_ARRIVAL)}{opacity:0.92;fill:var(--ac-1)}` +
    `${t(FLASH - 0.1)}{opacity:0.92;fill:var(--ac-2)}` +
    `${t(FLASH + 0.4)},100%{opacity:0;fill:var(--ac-2)}}` +
    // Финальная X: вспышка и посадка
    `@keyframes logoX{` +
    `0%,${t(FLASH - 0.1)}{opacity:0;transform:scale(1.25);fill:var(--flash)}` +
    `${t(FLASH + 0.3)}{opacity:1;transform:scale(1.18);fill:var(--flash)}` +
    `${t(FLASH + 2)}{opacity:1;transform:scale(1);fill:var(--ac-3)}` +
    `${t(FLASH + 4)},${t(HOLD_END)}{opacity:1;transform:scale(1);fill:var(--ac)}` +
    `${t(OUT_END)},100%{opacity:0;transform:scale(1);fill:var(--ac)}}` +
    // Ядро и ударная волна
    `@keyframes coreCharge{` +
    `0%,${t(GATHER_START + 4)}{opacity:0;transform:translate(-50%,-50%) scale(0.2)}` +
    `${t(GATHER_END + 1)}{opacity:0.15;transform:translate(-50%,-50%) scale(0.5)}` +
    `${t(LAST_ARRIVAL)}{opacity:0.35;transform:translate(-50%,-50%) scale(1)}` +
    `${t(FLASH)}{opacity:1;transform:translate(-50%,-50%) scale(1.8)}` +
    `${t(FLASH + 3)},100%{opacity:0;transform:translate(-50%,-50%) scale(3.4)}}` +
    `@keyframes shockwave{` +
    `0%,${t(FLASH - 0.1)}{opacity:0;transform:translate(-50%,-50%) scale(0.05)}` +
    `${t(FLASH)}{opacity:0.9;transform:translate(-50%,-50%) scale(0.1)}` +
    `${t(FLASH + 3.5)},100%{opacity:0;transform:translate(-50%,-50%) scale(7)}}` +
    // Красная волна по фону
    `@keyframes bgWave{` +
    `0%,${t(FLASH - 0.1)}{opacity:0;transform:translate(-50%,-50%) scale(0.02)}` +
    `${t(FLASH + 0.1)}{opacity:1;transform:translate(-50%,-50%) scale(0.03);animation-timing-function:cubic-bezier(0.15,0.6,0.25,1)}` +
    `${t(FLASH + 3.5)},${t(FLASH + 7)}{opacity:1;transform:translate(-50%,-50%) scale(1)}` +
    `${t(FLASH + 10)},100%{opacity:0;transform:translate(-50%,-50%) scale(1)}}`
  )
}

const STATIC_CSS = `
.army-gather{animation:armyGather ${CYCLE}s linear infinite backwards;will-change:transform,opacity}
.anim-depth-1{animation:floatDepth1 ${CYCLE}s ease-in-out infinite backwards}
.anim-depth-2{animation:floatDepth2 ${CYCLE}s ease-in-out infinite backwards}
.anim-depth-3{animation:floatDepth3 ${CYCLE}s ease-in-out infinite backwards}
.logo-letters{fill:var(--ac);animation:logoRise ${CYCLE}s linear infinite backwards;will-change:opacity}
.logo-letters-2{animation-delay:0.2s}
.logo-ghost{animation:logoGhost ${CYCLE}s ease-in-out infinite backwards}
.logo-fill{fill:var(--ac);opacity:0;animation:logoFill ${CYCLE}s ease-in-out infinite backwards}
.logo-x{fill:var(--ac);transform-box:fill-box;transform-origin:center;animation:logoX ${CYCLE}s cubic-bezier(0.16,1,0.3,1) infinite backwards}
.core-charge{animation:coreCharge ${CYCLE}s cubic-bezier(0.2,0.7,0.2,1) infinite backwards}
.shockwave{animation:shockwave ${CYCLE}s cubic-bezier(0.1,0.7,0.3,1) infinite backwards}
.bg-wave{animation:bgWave ${CYCLE}s ease-in-out infinite backwards;will-change:transform,opacity}
@media (prefers-reduced-motion:reduce){
.army-gather,.anim-depth-1,.anim-depth-2,.anim-depth-3,.logo-letters,
.logo-ghost,.logo-fill,.logo-x,.core-charge,.shockwave,.bg-wave{animation:none!important}
.logo-letters,.logo-x{opacity:1}
.logo-ghost,.logo-fill,.core-charge,.shockwave,.bg-wave{opacity:0}
.army-gather{opacity:0.2}
}
`

const BG_CSS = [gatherCss(), floatCss(), timelineCss(), STATIC_CSS].join('\n')

type Target = { dx: number; dy: number; px: number; py: number; s: number }
type Wave = { x: number; y: number; size: number }

// ---------- Определение светлой/тёмной темы приложения ----------
function detectLightTheme(): boolean {
  const els: (HTMLElement | null)[] = [document.documentElement, document.body]

  for (const el of els) {
    if (!el) continue
    const attr = el.getAttribute('data-theme') || el.getAttribute('data-mode')
    if (attr) return attr.toLowerCase().includes('light')
  }
  for (const el of els) {
    if (!el) continue
    if (el.classList.contains('light')) return true
    if (el.classList.contains('dark')) return false
  }
  const cs = document.documentElement.style.colorScheme
  if (cs === 'light') return true
  if (cs === 'dark') return false

  // Запасной вариант: цвет текста body. Тёмный текст = светлая тема.
  const m = getComputedStyle(document.body).color.match(/\d+(\.\d+)?/g)
  if (m && m.length >= 3) {
    const [r, g, b] = m.map(Number)
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    return lum < 0.5
  }
  return false
}

// подписка на смену темы (атрибуты html/body) — для useSyncExternalStore
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb)
  const opts = { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode', 'style'] }
  mo.observe(document.documentElement, opts)
  mo.observe(document.body, opts)
  return () => mo.disconnect()
}

export default function PortalBackground({ type = 'narxoz-x', accent }: PortalBackgroundProps) {
  const mounted = useIsClient()
  const isLight = useSyncExternalStore(subscribeTheme, detectLightTheme, () => false)
  const [targets, setTargets] = useState<Target[] | null>(null)
  const [wave, setWave] = useState<Wave>({ x: 0, y: 0, size: 0 })
  const [animOn, setAnimOn] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const armyRef = useRef<HTMLDivElement>(null)
  const isScene = type === 'narxoz-x' || type === 'emerald'

  // Анимацию фона можно выключить кнопкой (выбор хранится в браузере)
  useEffect(() => {
    const read = () => {
      try {
        // в спокойном режиме фон тоже стоит на месте — летающие X больше всего утомляют глаза
        const v = localStorage.getItem('portal-anim')
        setAnimOn(v !== 'off' && v !== 'calm')
      } catch {}
    }
    read()
    window.addEventListener('portal-anim-change', read)
    return () => window.removeEventListener('portal-anim-change', read)
  }, [])


  // Считаем, куда лететь каждой X, до какого размера уменьшиться и откуда расходится волна
  useEffect(() => {
    if (!isScene || !mounted || !animOn) return
    const measure = () => {
      const root = rootRef.current
      const slot = slotRef.current
      const army = armyRef.current
      if (!root || !slot || !army) return
      const W = root.clientWidth
      const H = root.clientHeight
      const r = slot.getBoundingClientRect()
      const rr = root.getBoundingClientRect()
      const cx = r.left - rr.left + r.width / 2
      const cy = r.top - rr.top + r.height / 2
      const s = r.height / army.offsetHeight
      setTargets(
        ARMY.map(([l, tp], i) => {
          const dx = cx - (W * l) / 100
          const dy = cy - (H * tp) / 100
          const k = (i % 2 === 0 ? 1 : -1) * 0.28 // направление и сила изгиба дуги
          return { dx, dy, px: -dy * k, py: dx * k, s }
        })
      )
      setWave({ x: cx, y: cy, size: 2 * Math.hypot(W, H) })
    }
    let raf = 0
    const schedule = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(measure)
    }
    measure()
    const late = window.setTimeout(schedule, 400)
    window.addEventListener('resize', schedule)
    window.addEventListener('orientationchange', schedule)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(late)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('orientationchange', schedule)
    }
  }, [mounted, isScene, animOn])

  // Анимация выключена: спокойный фон без движения
  if (isScene && mounted && !animOn) {
    return (
      <div
        className={`portal-bg fixed inset-0 pointer-events-none overflow-hidden z-0 ${isLight ? 'bg-[#f4f5f7]' : 'bg-[#0a0809]'}`}
        style={{ height: '100lvh' }}
      >
        <div
          className="absolute -top-40 -right-40 w-[42rem] h-[42rem]"
          style={{ background: `radial-gradient(closest-side, ${rgba(hexToRgb(accent ?? (type === 'emerald' ? '#0E9F6E' : '#C8323B')), isLight ? 0.08 : 0.15)} 0%, ${rgba(hexToRgb(accent ?? (type === 'emerald' ? '#0E9F6E' : '#C8323B')), isLight ? 0.08 : 0.15)} 30%, transparent 100%)` }}
        />
        <div
          className={`absolute inset-0 ${isLight ? 'opacity-[0.06]' : 'opacity-[0.05]'}`}
          style={{
            backgroundImage: `radial-gradient(${isLight ? '#000000' : '#ffffff'} 1px, transparent 1px)`,
            backgroundSize: '28px 28px',
          }}
        />
      </div>
    )
  }

  if (type === 'light') {
    return (
      <div className="portal-bg fixed inset-0 pointer-events-none z-0 bg-[#f4f5f7] overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[35rem] h-[35rem] animate-pulse" style={{ background: 'radial-gradient(closest-side, rgba(239,68,68,.07) 0%, rgba(239,68,68,.07) 30%, transparent 100%)' }} />
        <div className="absolute -bottom-32 -right-32 w-[35rem] h-[35rem] animate-pulse" style={{ animationDuration: '8s', background: 'radial-gradient(closest-side, rgba(220,38,38,.07) 0%, rgba(220,38,38,.07) 30%, transparent 100%)' }} />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: `radial-gradient(#000000 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }}
        />
      </div>
    )
  }

  if (type === 'dark') {
    return (
      <div className="portal-bg fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#09090a]">
        <div className="absolute -top-40 -right-40 w-[35rem] h-[35rem]" style={{ background: 'radial-gradient(closest-side, rgba(255,255,255,.06) 0%, rgba(255,255,255,.06) 30%, transparent 100%)' }} />

        {mounted && (
          <div className="absolute inset-0 overflow-hidden text-white font-black select-none pointer-events-none">
            <div className="absolute top-[25%] left-[18%] text-7xl animate-float-slow opacity-15">X</div>
            <div className="absolute top-[60%] right-[22%] text-8xl animate-float-delayed opacity-10">X</div>
          </div>
        )}

        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `radial-gradient(#ffffff 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }}
        />
      </div>
    )
  }

  // Основная тема: армия -> по одной врезается в пустое место логотипа -> вспышка -> красная волна.
  // Название поднимается снизу как рассвет. Цвета подстраиваются под светлую / тёмную тему.
  const base = hexToRgb(accent ?? (type === 'emerald' ? '#0E9F6E' : '#C8323B'))
  const hx = (c: [number, number, number]) => rgbToHex(c)
  const themeVars = {
    '--ac': hx(base),
    '--ac-1': hx(lighten(base, 0.08)),
    '--ac-2': hx(lighten(base, 0.16)),
    '--ac-3': hx(lighten(base, 0.3)),
    '--flash': isLight ? hx(lighten(base, 0.5)) : '#ffffff',
    '--glow-peak': isLight ? rgba(base, 0.55) : rgba(lighten(base, 0.3), 1),
    '--glow-hold': isLight ? rgba(base, 0.3) : rgba(base, 0.75),
    '--glow-zero': rgba(base, 0),
    '--wave-a': isLight ? rgba(base, 0.16) : rgba(darken(base, 0.3), 0.5),
    '--wave-b': isLight ? rgba(base, 0.12) : rgba(darken(base, 0.5), 0.42),
    '--wave-c': isLight ? rgba(base, 0.22) : rgba(darken(base, 0.15), 0.55),
    height: '100lvh',
  } as CSSProperties

  return (
    <div
      ref={rootRef}
      className={`portal-bg fixed inset-0 pointer-events-none overflow-hidden z-0 select-none transition-colors duration-500 ${
        isLight ? 'bg-[#f4f5f7]' : 'bg-[#0a0809]'
      }`}
      style={themeVars}
    >
      {/* Все анимации сгенерированы из таймлайна в начале файла */}
      <style dangerouslySetInnerHTML={{ __html: BG_CSS }} />

      {/* Мягкие подложки */}
      <div
        className="absolute -top-40 -right-40 w-[42rem] h-[42rem]"
          style={{ background: `radial-gradient(closest-side, ${rgba(base, isLight ? 0.08 : 0.15)} 0%, ${rgba(base, isLight ? 0.08 : 0.15)} 30%, transparent 100%)` }}
      />
      <div
        className="absolute top-1/2 -left-40 w-[36rem] h-[36rem]"
          style={{ background: `radial-gradient(closest-side, ${isLight ? rgba(base, 0.05) : rgba(darken(base, 0.45), 0.2)} 0%, ${isLight ? rgba(base, 0.05) : rgba(darken(base, 0.45), 0.2)} 30%, transparent 100%)` }}
      />

      {mounted && (
        <>
          {/* Красная волна по фону: расходится из пустого места логотипа */}
          <div
            className="bg-wave absolute rounded-full"
            style={{
              left: wave.x,
              top: wave.y,
              width: wave.size,
              height: wave.size,
              opacity: 0,
              background:
                'radial-gradient(circle closest-side, var(--wave-a) 0%, var(--wave-b) 60%, var(--wave-c) 88%, transparent 100%)',
            }}
          />

          {/* Логотип NAR_OZ с пустым местом под X */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative" style={{ width: 'min(70vw, 46rem)' }}>
              <svg className="block w-full h-auto" viewBox="0 0 870 250" role="img" aria-label="NARXOZ">
                <defs>
                  {/* Горизонт: всё, что ниже y=182, скрыто */}
                  <clipPath id="narxozHorizon">
                    <rect x="-50" y="-100" width="970" height="282" />
                  </clipPath>
                  </defs>

                {/* Буквы поднимаются из-за горизонта */}
                <g clipPath="url(#narxozHorizon)">
                  <g className="logo-letters">
                    <path d={P_N} />
                    <path d={P_A} fillRule="evenodd" />
                    <path d={P_R} fillRule="evenodd" />
                  </g>
                  <g className="logo-letters logo-letters-2">
                    <path d={P_O} fillRule="evenodd" />
                    <path d={P_Z} />
                  </g>
                </g>

                {/* Бледный контур места, куда летит армия */}
                <path className="logo-ghost" d={P_X} fill="none" strokeWidth="2.5" strokeLinejoin="round" style={{ opacity: 0, stroke: 'var(--ac)' }} />
                {/* Заполнение X по мере прилёта */}
                <path className="logo-fill" d={P_X} />
                {/* Настоящая X логотипа: вспышка и посадка */}
                <path className="logo-x" d={P_X} style={{ opacity: 0 }} />
              </svg>

              {/* Цель для армии: точно по области X */}
              <div
                ref={slotRef}
                className="absolute"
                style={{
                  left: SLOT_LEFT,
                  top: SLOT_TOP,
                  width: '21.84%',
                  height: '93.2%',
                  transform: 'translate(-50%, -50%)',
                }}
              />

              {/* Ядро и ударная волна */}
              <div
                className="core-charge absolute rounded-full"
                style={{
                  left: SLOT_LEFT,
                  top: SLOT_TOP,
                  width: '30%',
                  aspectRatio: '1',
                  opacity: 0,
                  background: isLight
                    ? `radial-gradient(circle, ${rgba(lighten(base, 0.4), 0.85)} 0%, ${rgba(lighten(base, 0.15), 0.6)} 25%, ${rgba(base, 0.25)} 50%, transparent 70%)`
                    : `radial-gradient(circle, rgba(255,255,255,0.95) 0%, ${rgba(lighten(base, 0.3), 0.85)} 22%, ${rgba(base, 0.45)} 48%, transparent 70%)`,
                }}
              />
              <div
                className="shockwave absolute rounded-full"
                style={{
                  left: SLOT_LEFT,
                  top: SLOT_TOP,
                  width: '12%',
                  aspectRatio: '1',
                  opacity: 0,
                  border: `3px solid ${rgba(lighten(base, 0.35), 0.9)}`,
                  boxShadow: `0 0 40px ${rgba(lighten(base, 0.1), 0.8)}, inset 0 0 40px ${rgba(lighten(base, 0.1), 0.5)}`,
                }}
              />
            </div>
          </div>

          {/* Армия X: формой X из логотипа. Прилёт по одной */}
          {ARMY.map(([l, tp, depth, spin], i) => {
            const tg = targets?.[i] ?? { dx: 0, dy: 0, px: 0, py: 0, s: 1 }
            const delay = `${(i * ARRIVAL_GAP).toFixed(2)}s`
            const o = depth === 2 ? 0.26 : depth === 3 ? 0.18 : 0.14
            const b = depth === 2 ? '0px' : depth === 3 ? '2px' : '3px'
            return (
              <div
                key={i}
                className="absolute h-24 w-[78px] sm:h-32 sm:w-[104px] md:h-36 md:w-[117px]"
                style={{ left: `${l}%`, top: `${tp}%`, transform: 'translate(-50%, -50%)' }}
              >
                <div
                  className="army-gather h-full w-full"
                  style={
                    {
                      animationDelay: delay,
                      '--tx': `${tg.dx}px`,
                      '--ty': `${tg.dy}px`,
                      '--px': `${tg.px}px`,
                      '--py': `${tg.py}px`,
                      '--ts': tg.s,
                      '--spin': spin,
                      '--o': o,
                      '--b': b,
                    } as CSSProperties
                  }
                >
                  <div
                    ref={i === 0 ? armyRef : undefined}
                    className={`anim-depth-${depth} h-full w-full`}
                    style={{ animationDelay: delay }}
                  >
                    <svg viewBox={X_VIEWBOX} className="block w-full h-full" aria-hidden="true">
                      <path d={P_X} style={{ fill: 'var(--ac)' }} />
                    </svg>
                  </div>
                </div>
              </div>
            )
          })}
        </>
      )}

      {/* Микро-сетка */}
      <div
        className={`absolute inset-0 ${isLight ? 'opacity-[0.06]' : 'opacity-[0.05]'}`}
        style={{
          backgroundImage: `radial-gradient(${isLight ? '#000000' : '#ffffff'} 1px, transparent 1px)`,
          backgroundSize: '28px 28px',
        }}
      />
    </div>
  )
}
