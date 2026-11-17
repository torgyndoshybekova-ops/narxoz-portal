// Переход «экран рассыпается» (5 нажатий на логотип → презентация).
// Снимок страницы браузер сделать не даёт, поэтому эффект поверх неё:
//   1) сбой: страница дёргается, цвета разъезжаются (класс html.pz-glitch, ~0,6 с);
//   2) распад: от точки нажатия волной (~3,5 с) квадратики экрана «исчезают» в цвет фона презентации,
//      из каждого вылетает частица — цифра, буква NARXOZ или пиксель — медленно падает и тает;
//   3) экран закрыт — тёмная пауза 4 с (частицы оседают), потом открываем презентацию (go).
// Без анимаций (reduced motion / «Выкл») — сразу go().

const CHARS = '01NARXOZ<>/{}#ӘҚҰ'
const GLITCH = 600 // мс — сбой страницы
const SPREAD = 3200 // мс — за сколько волна распада проходит весь экран
const LIFE = 1900 // мс — сколько живёт частица
const HOLD = 4000 // мс — тёмная пауза после того, как экран полностью исчез
// цвета — как у тем презентации (тема запоминается в localStorage 'pz-theme')
const THEME: Record<string, { bg: string; p: string[] }> = {
  night: { bg: '#0B0B0F', p: ['#E11D48', '#FF7A59', '#F5F3F0', '#7C1D6F'] },
  paper: { bg: '#F6F2EC', p: ['#C41230', '#E8452C', '#1C1B1A', '#F7B8C6'] },
  red: { bg: '#A90F28', p: ['#FFD25A', '#FFFFFF', '#FF7A45', '#6A0818'] },
}

type P = { x: number; y: number; vx: number; vy: number; ch: string | null; c: string; born: number; s: number }

export function shatterTo(origin: { x: number; y: number }, go: () => void) {
  const html = document.documentElement
  if (html.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return go()
  let theme = 'night'
  try { theme = localStorage.getItem('pz-theme') || 'night' } catch {}
  const T = THEME[theme] ?? THEME.night

  // 1) сбой
  html.classList.add('pz-glitch')

  const cv = document.createElement('canvas')
  cv.className = 'pz-shatter'
  document.body.appendChild(cv)
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = window.innerWidth
  const H = window.innerHeight
  cv.width = W * dpr
  cv.height = H * dpr
  const ctx = cv.getContext('2d')
  if (!ctx) { cv.remove(); html.classList.remove('pz-glitch'); return go() }
  ctx.scale(dpr, dpr)

  // сетка квадратиков; у каждого — момент исчезновения: чем дальше от логотипа, тем позже (+ немного случайности)
  const S = 22
  const cols = Math.ceil(W / S)
  const rows = Math.ceil(H / S)
  const maxD = Math.hypot(Math.max(origin.x, W - origin.x), Math.max(origin.y, H - origin.y))
  const cells: { x: number; y: number; t: number; done: boolean }[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * S
    const y = r * S
    const d = Math.hypot(x + S / 2 - origin.x, y + S / 2 - origin.y) / maxD
    cells.push({ x, y, t: GLITCH + d * SPREAD + Math.random() * 500, done: false })
  }
  const parts: P[] = []
  const t0 = performance.now()
  let opened = false
  let fadeFrom = 0
  let holdUntil = 0 // когда закончится тёмная пауза
  let raf = 0

  const frame = (now: number) => {
    const t = now - t0
    if (t > GLITCH) html.classList.remove('pz-glitch')
    // квадратики, чьё время пришло, закрашиваются цветом фона и выпускают частицу
    ctx.globalAlpha = 1
    for (const cell of cells) {
      if (cell.done || t < cell.t) continue
      cell.done = true
      if (Math.random() < 0.55) {
        const ang = Math.atan2(cell.y - origin.y, cell.x - origin.x) + (Math.random() - 0.5) * 1.2
        const sp = 0.5 + Math.random() * 1.6 // медленно: частицы «осыпаются», а не взрываются
        parts.push({
          x: cell.x + S / 2, y: cell.y + S / 2, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 1.1,
          ch: Math.random() < 0.6 ? CHARS[Math.floor(Math.random() * CHARS.length)] : null,
          c: T.p[Math.floor(Math.random() * T.p.length)], born: now, s: 8 + Math.random() * 10,
        })
      }
    }
    // фон: все «исчезнувшие» квадратики (перерисовываем целиком — частицы ниже рисуются поверх)
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = T.bg
    ctx.globalAlpha = opened ? Math.max(0, 1 - (now - fadeFrom) / 450) : 1
    for (const cell of cells) if (cell.done) ctx.fillRect(cell.x, cell.y, S + 0.5, S + 0.5)
    // частицы летят, падают и тают за ~0,9 с
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of parts) {
      const age = (now - p.born) / LIFE
      if (age >= 1) continue
      p.x += p.vx
      p.y += p.vy
      p.vy += 0.045 // мягкая гравитация
      ctx.globalAlpha = (1 - age) * (opened ? Math.max(0, 1 - (now - fadeFrom) / 700) : 1)
      ctx.fillStyle = p.c
      if (p.ch) {
        ctx.font = `700 ${p.s + 4}px ui-monospace, Menlo, monospace`
        ctx.fillText(p.ch, p.x, p.y)
      } else ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s * 0.7, p.s * 0.7)
    }
    // весь экран «съеден» — тёмная пауза, потом открываем презентацию под покрытием, и покрытие тает
    if (!holdUntil && cells.every((c) => c.done)) holdUntil = now + HOLD
    if (!opened && holdUntil && now >= holdUntil) {
      opened = true
      fadeFrom = now + 250 // даём презентации отрисоваться
      go()
    }
    if (opened && now - fadeFrom > 750) {
      cv.remove()
      return
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  // страховка: что бы ни случилось, убрать эффект (сбой + распад + пауза + запас)
  setTimeout(() => {
    cancelAnimationFrame(raf)
    html.classList.remove('pz-glitch')
    if (!opened) go()
    cv.remove()
  }, GLITCH + SPREAD + 500 + HOLD + 3000)
}
