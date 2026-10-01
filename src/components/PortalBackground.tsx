'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'

export type BackgroundType = 'narxoz-x' | 'dark' | 'light' | 'emerald'

interface PortalBackgroundProps {
  type?: BackgroundType
}

// ---------- Логотип NARXOZ (векторная перерисовка, viewBox 0 0 870 250) ----------
const BRAND = '#C8323B'
const P_N = 'M13 40H39L104 122V40H132V175H107L41 92V175H13Z'
const P_A = 'M156 175L213 39H238L295 175H270L257 144.5H194L181 175Z M207 120H244L225.5 76Z'
const P_R =
  'M319 40H386A45.3 45.3 0 0 1 403.7 127.2L431.5 175H402L373 130.6H347.5V175H319Z M347.5 65.5H382A20.25 20.25 0 0 1 382 106H347.5Z'
const P_X =
  'M436 12H465L512.7 82.9L541.5 40H571L527.4 104.8L616 236.5H587L513 126.4L480.2 175H450.7L498.1 104.4Z'
const P_O =
  'M585 107.5a71.5 69.5 0 1 0 143 0a71.5 69.5 0 1 0 -143 0Z M615 107.4a41.7 43.6 0 1 0 83.4 0a41.7 43.6 0 1 0 -83.4 0Z'
const P_Z = 'M746 40H857V64L784 151H858V175H746V151L819 64H746Z'

// Область X в логотипе: x 430..620, y 8..241 -> центр (525, 124.5)
const X_VIEWBOX = '430 8 190 233'
const SLOT_LEFT = '60.34%'
const SLOT_TOP = '49.8%'

// [left %, top %, глубина, поворот при слиянии (кратен 360, чтобы X села ровно)]
const ARMY: [number, number, 1 | 2 | 3, number][] = [
  [14, 18, 1, 360], [38, 12, 2, -360], [62, 16, 3, 720], [86, 22, 1, -360],
  [10, 48, 3, -720], [34, 52, 1, 360], [66, 50, 2, -360], [90, 54, 3, 720],
  [16, 82, 2, 360], [40, 86, 3, -720], [64, 80, 1, 360], [86, 84, 2, -360],
]

// =====================================================================
//  ТАЙМЛАЙН (в секундах). Всё остальное считается от этих чисел.
// =====================================================================
const GATHER_START = 26 // армия начинает лететь к логотипу (до этого свободно плавает)
const GATHER_END = 39 // первая X долетает; сбор длится GATHER_END - GATHER_START секунд
const ARRIVAL_GAP = 0.5 // пауза между прилётами соседних X
const SUNRISE_START = 21 // название начинает подниматься «как рассвет»
const SUNRISE_END = 31 // название поднялось полностью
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
    '0%{opacity:0;transform:translate3d(0,0,0) scale(1) rotate(0deg);filter:blur(var(--b))}' +
    `${t(3)}{opacity:var(--o)}` +
    `${t(GATHER_START)}{opacity:var(--o);transform:translate3d(0,0,0) scale(1) rotate(0deg);filter:blur(var(--b))}`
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
      `filter:blur(calc(var(--b) * ${(1 - f).toFixed(4)}))}`
  }
  const end =
    'opacity:0;transform:translate3d(var(--tx),var(--ty),0) scale(calc(var(--ts) * 0.8)) rotate(calc(var(--spin) * 1deg));filter:blur(2px)'
  css += `${t(GATHER_END + DISSOLVE)}{${end}}100%{${end}}}`
  return css
}

// ---------- Рассвет, логотип, вспышка, красная волна ----------
function timelineCss(): string {
  const Z = 'var(--glow-zero)'
  return (
    // Буквы поднимаются из-за линии горизонта
    `@keyframes logoRise{` +
    `0%,${t(SUNRISE_START)}{transform:translateY(150px);fill:#ffb48a;animation-timing-function:cubic-bezier(0.22,0.7,0.2,1)}` +
    `${t(SUNRISE_END)}{transform:translateY(0);fill:#C8323B;opacity:1}` +
    `${t(HOLD_END)}{transform:translateY(0);fill:#C8323B;opacity:1}` +
    `${t(OUT_END)},100%{transform:translateY(-14px);fill:#C8323B;opacity:0}}` +
    // Зарево за буквами
    `@keyframes sunGlow{` +
    `0%,${t(SUNRISE_START - 1)}{opacity:0;transform:scale(0.4)}` +
    `${t(SUNRISE_END - 2)}{opacity:calc(var(--sun-k) * 1);transform:scale(1)}` +
    `${t(SUNRISE_END + 3)}{opacity:calc(var(--sun-k) * 0.4);transform:scale(1.04)}` +
    `${t(FLASH - 1)}{opacity:calc(var(--sun-k) * 0.3);transform:scale(1.04)}` +
    `${t(OUT_END)},100%{opacity:0;transform:scale(1.04)}}` +
    // Тонкая светящаяся линия горизонта
    `@keyframes horizonLine{` +
    `0%,${t(SUNRISE_START)}{opacity:0}` +
    `${t(SUNRISE_START + 1.5)}{opacity:0.95}` +
    `${t(SUNRISE_END)}{opacity:0.95}` +
    `${t(SUNRISE_END + 2.5)},100%{opacity:0}}` +
    // Бледный контур места для X
    `@keyframes logoGhost{` +
    `0%,${t(SUNRISE_END - 3)}{opacity:0}` +
    `${t(SUNRISE_END + 2)}{opacity:0.45}` +
    `${t(GATHER_END)}{opacity:0.8}` +
    `${t(LAST_ARRIVAL)},${t(FLASH - 0.1)}{opacity:0.9}` +
    `${t(FLASH + 0.4)},100%{opacity:0}}` +
    // Заряд: X наполняется красным по мере прилётов
    `@keyframes logoFill{` +
    `0%,${t(GATHER_END - 1)}{opacity:0;fill:#C8323B}` +
    `${t(LAST_ARRIVAL)}{opacity:0.92;fill:#d83a48}` +
    `${t(FLASH - 0.1)}{opacity:0.92;fill:#e8485a}` +
    `${t(FLASH + 0.4)},100%{opacity:0;fill:#e8485a}}` +
    // Финальная X: вспышка и посадка
    `@keyframes logoX{` +
    `0%,${t(FLASH - 0.1)}{opacity:0;transform:scale(1.25);fill:var(--flash)}` +
    `${t(FLASH + 0.3)}{opacity:1;transform:scale(1.18);fill:var(--flash)}` +
    `${t(FLASH + 2)}{opacity:1;transform:scale(1);fill:#ff4d63}` +
    `${t(FLASH + 4)},${t(HOLD_END)}{opacity:1;transform:scale(1);fill:#C8323B}` +
    `${t(OUT_END)},100%{opacity:0;transform:scale(1);fill:#C8323B}}` +
    // Свечение логотипа
    `@keyframes logoGlow{` +
    `0%,${t(FLASH - 1)}{filter:drop-shadow(0 0 0 ${Z})}` +
    `${t(FLASH + 0.6)}{filter:drop-shadow(0 0 45px var(--glow-peak))}` +
    `${t(FLASH + 4)},${t(HOLD_END)}{filter:drop-shadow(0 0 22px var(--glow-hold))}` +
    `${t(OUT_END)},100%{filter:drop-shadow(0 0 0 ${Z})}}` +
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
.army-gather{animation:armyGather ${CYCLE}s linear infinite backwards;will-change:transform,opacity,filter}
.anim-depth-1{animation:floatDepth1 ${CYCLE}s ease-in-out infinite backwards;will-change:transform}
.anim-depth-2{animation:floatDepth2 ${CYCLE}s ease-in-out infinite backwards;will-change:transform}
.anim-depth-3{animation:floatDepth3 ${CYCLE}s ease-in-out infinite backwards;will-change:transform}
.logo-letters{fill:#C8323B;animation:logoRise ${CYCLE}s linear infinite backwards;will-change:transform}
.logo-letters-2{animation-delay:0.5s}
.sun-glow{opacity:0;transform-box:fill-box;transform-origin:center;animation:sunGlow ${CYCLE}s ease-in-out infinite backwards}
.horizon{opacity:0;animation:horizonLine ${CYCLE}s ease-in-out infinite backwards}
.logo-ghost{animation:logoGhost ${CYCLE}s ease-in-out infinite backwards}
.logo-fill{fill:#C8323B;opacity:0;animation:logoFill ${CYCLE}s ease-in-out infinite backwards}
.logo-x{fill:#C8323B;transform-box:fill-box;transform-origin:center;animation:logoX ${CYCLE}s cubic-bezier(0.16,1,0.3,1) infinite backwards}
.logo-glow{animation:logoGlow ${CYCLE}s ease-in-out infinite backwards}
.core-charge{animation:coreCharge ${CYCLE}s cubic-bezier(0.2,0.7,0.2,1) infinite backwards}
.shockwave{animation:shockwave ${CYCLE}s cubic-bezier(0.1,0.7,0.3,1) infinite backwards}
.bg-wave{animation:bgWave ${CYCLE}s ease-in-out infinite backwards;will-change:transform,opacity}
@media (prefers-reduced-motion:reduce){
.army-gather,.anim-depth-1,.anim-depth-2,.anim-depth-3,.logo-letters,.sun-glow,.horizon,
.logo-ghost,.logo-fill,.logo-x,.logo-glow,.core-charge,.shockwave,.bg-wave{animation:none!important}
.logo-letters,.logo-x{opacity:1}
.sun-glow,.horizon,.logo-ghost,.logo-fill,.core-charge,.shockwave,.bg-wave{opacity:0}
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

export default function PortalBackground({ type = 'narxoz-x' }: PortalBackgroundProps) {
  const [mounted, setMounted] = useState(false)
  const [isLight, setIsLight] = useState(false)
  const [targets, setTargets] = useState<Target[] | null>(null)
  const [wave, setWave] = useState<Wave>({ x: 0, y: 0, size: 0 })
  const rootRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const armyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setIsLight(detectLightTheme())
    setMounted(true)

    const update = () => setIsLight(detectLightTheme())
    const mo = new MutationObserver(update)
    const opts = { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode', 'style'] }
    mo.observe(document.documentElement, opts)
    mo.observe(document.body, opts)
    return () => mo.disconnect()
  }, [])

  // Считаем, куда лететь каждой X, до какого размера уменьшиться и откуда расходится волна
  useEffect(() => {
    if (type !== 'narxoz-x' || !mounted) return
    const measure = () => {
      const root = rootRef.current
      const slot = slotRef.current
      const army = armyRef.current
      if (!root || !slot || !army) return
      const W = root.clientWidth
      const H = root.clientHeight
      const r = slot.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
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
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [mounted, type])

  if (type === 'light') {
    return (
      <div className="fixed inset-0 pointer-events-none z-0 bg-[#f4f5f7] overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[35rem] h-[35rem] rounded-full bg-red-500/5 blur-[100px] animate-pulse" />
        <div className="absolute -bottom-32 -right-32 w-[35rem] h-[35rem] rounded-full bg-red-600/5 blur-[100px] animate-pulse" style={{ animationDuration: '8s' }} />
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

  if (type === 'emerald') {
    return (
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#06100c]">
        <div className="absolute -top-40 -right-40 w-[38rem] h-[38rem] rounded-full bg-emerald-600/15 blur-[130px] animate-pulse" />

        {mounted && (
          <div className="absolute inset-0 overflow-hidden text-emerald-400 font-black select-none pointer-events-none">
            <div className="absolute top-[20%] left-[15%] text-7xl animate-float-slow opacity-15">X</div>
            <div className="absolute top-[65%] right-[20%] text-8xl animate-float-delayed opacity-10">X</div>
          </div>
        )}

        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `radial-gradient(#ffffff 1px, transparent 1px)`,
            backgroundSize: '28px 28px',
          }}
        />
      </div>
    )
  }

  if (type === 'dark') {
    return (
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#09090a]">
        <div className="absolute -top-40 -right-40 w-[35rem] h-[35rem] rounded-full bg-white/5 blur-[120px]" />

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
  const themeVars = {
    '--flash': isLight ? '#ff7a8a' : '#ffffff',
    '--glow-peak': isLight ? 'rgba(200,50,59,0.55)' : 'rgba(255,70,90,1)',
    '--glow-hold': isLight ? 'rgba(200,50,59,0.30)' : 'rgba(200,50,59,0.75)',
    '--glow-zero': 'rgba(200,50,59,0)',
    '--wave-a': isLight ? 'rgba(200,50,59,0.16)' : 'rgba(140,10,30,0.50)',
    '--wave-b': isLight ? 'rgba(200,50,59,0.12)' : 'rgba(105,8,24,0.42)',
    '--wave-c': isLight ? 'rgba(200,50,59,0.22)' : 'rgba(170,18,42,0.55)',
    '--sun-k': isLight ? '0.5' : '1',
  } as CSSProperties

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 pointer-events-none overflow-hidden z-0 select-none transition-colors duration-500 ${
        isLight ? 'bg-[#f4f5f7]' : 'bg-[#0a0809]'
      }`}
      style={themeVars}
    >
      {/* Все анимации сгенерированы из таймлайна в начале файла */}
      <style dangerouslySetInnerHTML={{ __html: BG_CSS }} />

      {/* Мягкие подложки */}
      <div
        className={`absolute -top-40 -right-40 w-[42rem] h-[42rem] rounded-full blur-[140px] animate-pulse ${
          isLight ? 'bg-[#C41230]/8' : 'bg-[#C41230]/15'
        }`}
        style={{ animationDuration: '6s' }}
      />
      <div
        className={`absolute top-1/2 -left-40 w-[36rem] h-[36rem] rounded-full blur-[130px] ${
          isLight ? 'bg-[#C41230]/5' : 'bg-[#8B0000]/10'
        }`}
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
              <svg className="logo-glow block w-full h-auto" viewBox="0 0 870 250" role="img" aria-label="NARXOZ">
                <defs>
                  {/* Горизонт: всё, что ниже y=182, скрыто */}
                  <clipPath id="narxozHorizon">
                    <rect x="-50" y="-100" width="970" height="282" />
                  </clipPath>
                  <radialGradient id="narxozSun">
                    <stop offset="0%" stopColor="#ff9a5a" stopOpacity="0.9" />
                    <stop offset="40%" stopColor="#e8503f" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#c8323b" stopOpacity="0" />
                  </radialGradient>
                  <linearGradient id="narxozHorizonLine" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0%" stopColor="#ff9a5a" stopOpacity="0" />
                    <stop offset="50%" stopColor="#ffc08a" stopOpacity="1" />
                    <stop offset="100%" stopColor="#ff9a5a" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Зарево над горизонтом */}
                <g clipPath="url(#narxozHorizon)">
                  <ellipse className="sun-glow" cx="435" cy="182" rx="470" ry="150" fill="url(#narxozSun)" />
                </g>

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

                {/* Светящаяся линия горизонта */}
                <rect className="horizon" x="0" y="181" width="870" height="2.2" fill="url(#narxozHorizonLine)" />

                {/* Бледный контур места, куда летит армия */}
                <path className="logo-ghost" d={P_X} fill="none" stroke={BRAND} strokeWidth="2.5" strokeLinejoin="round" style={{ opacity: 0 }} />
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
                    ? 'radial-gradient(circle, rgba(255,110,125,0.85) 0%, rgba(230,60,75,0.6) 25%, rgba(200,50,59,0.25) 50%, transparent 70%)'
                    : 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,70,90,0.85) 22%, rgba(200,50,59,0.45) 48%, transparent 70%)',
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
                  border: '3px solid rgba(255,100,118,0.9)',
                  boxShadow: '0 0 40px rgba(230,28,56,0.8), inset 0 0 40px rgba(230,28,56,0.5)',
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
                className="absolute w-0 h-0 flex items-center justify-center"
                style={{ left: `${l}%`, top: `${tp}%` }}
              >
                <div
                  className="army-gather shrink-0"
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
                    className={`anim-depth-${depth} h-24 sm:h-32 md:h-36`}
                    style={{ aspectRatio: '190 / 233', animationDelay: delay }}
                  >
                    <svg viewBox={X_VIEWBOX} className="block w-full h-full" aria-hidden="true">
                      <path d={P_X} fill={BRAND} />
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
