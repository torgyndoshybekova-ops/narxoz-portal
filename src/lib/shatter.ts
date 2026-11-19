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

// Холст на весь экран — с запасом по высоте (на телефоне панели браузера прячутся при прокрутке,
// и видимая высота меняется), размер задаём в пикселях, а не 100vh, чтобы рисунок не растягивался.
// Пока идёт эффект, страница не прокручивается: иначе по краям и между квадратиками видны полосы.
function makeCanvas() {
  const cv = document.createElement('canvas')
  cv.className = 'pz-shatter'
  const W = window.innerWidth
  // +160: в новых iOS панель Safari внизу полупрозрачная — под ней тоже должно быть закрыто
  const H = Math.max(window.innerHeight, document.documentElement.clientHeight, window.outerHeight || 0, window.screen?.height || 0) + 160
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  cv.width = Math.ceil(W * dpr)
  cv.height = Math.ceil(H * dpr)
  cv.style.width = `${W}px`
  cv.style.height = `${H}px`
  document.body.appendChild(cv)
  const html = document.documentElement
  const prevOverflow = html.style.overflow
  html.style.overflow = 'hidden'
  const stop = (e: Event) => e.preventDefault()
  window.addEventListener('wheel', stop, { passive: false })
  window.addEventListener('touchmove', stop, { passive: false })
  let done = false
  const remove = () => {
    if (done) return
    done = true
    cv.remove()
    html.style.overflow = prevOverflow
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchmove', stop)
  }
  return { cv, W, H, dpr, remove }
}

export function shatterTo(origin: { x: number; y: number }, go: () => void) {
  const html = document.documentElement
  if (html.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return go()
  let theme = 'night'
  try { theme = localStorage.getItem('pz-theme') || 'night' } catch {}
  const T = THEME[theme] ?? THEME.night

  // 1) сбой
  html.classList.add('pz-glitch')

  const { cv, W, H, dpr, remove } = makeCanvas()
  const ctx = cv.getContext('2d')
  if (!ctx) { remove(); html.classList.remove('pz-glitch'); return go() }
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
    if (holdUntil) ctx.fillRect(0, 0, W, H) // всё «съедено» — сплошной фон, без стыков
    else for (const cell of cells) if (cell.done) ctx.fillRect(cell.x, cell.y, S + 1, S + 1)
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
      remove()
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
    remove()
  }, GLITCH + SPREAD + 500 + HOLD + 3000)
}

// ===== Обратно: выход из презентации — экран «собирается» из частиц =====
//   1) экран сразу закрывается цветом фона презентации, под ним открывается портал (go);
//   2) когда страница портала готова, со всех сторон летят частицы (цифры, буквы NARXOZ, пиксели) —
//      каждая влетает в свой квадратик, и он становится «настоящим»: проявляется кусок страницы.
//      Волна идёт от краёв к логотипу — последним собирается он (обратный порядок распада);
//   3) в конце страница чуть «дёргается» (тот же сбой), как будто включилась.
const FLY = 900 // мс — полёт частицы до своего квадратика
const ASSEMBLE = 2800 // мс — за сколько волна сборки проходит экран
const WAIT_MAX = 6000 // мс — дольше страницу не ждём

export function assembleTo(go: () => void) {
  const html = document.documentElement
  if (html.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return go()
  let theme = 'night'
  try { theme = localStorage.getItem('pz-theme') || 'night' } catch {}
  const T = THEME[theme] ?? THEME.night

  const { cv, W, H, dpr, remove } = makeCanvas()
  const ctx = cv.getContext('2d')
  if (!ctx) { remove(); return go() }
  ctx.scale(dpr, dpr)
  ctx.fillStyle = T.bg
  ctx.fillRect(0, 0, W, H)

  const from = location.pathname
  go()

  const S = 22
  const cols = Math.ceil(W / S)
  const rows = Math.ceil(H / S)
  type Cell = { x: number; y: number; t: number; done: boolean; p: P | null; sx: number; sy: number }
  let cells: Cell[] = []
  let t0 = 0 // начало сборки (когда страница готова)
  let ready = 0 // когда заметили, что адрес сменился
  let glitchAt = 0
  const start = performance.now()
  let raf = 0

  // точка сборки — логотип на новой странице (последним собирается он)
  const prepare = () => {
    let ox = 48
    let oy = 36
    for (const el of document.querySelectorAll<HTMLElement>('button[aria-label="Narxoz"]')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) { ox = r.left + r.width / 2; oy = r.top + r.height / 2; break }
    }
    const maxD = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy))
    cells = []
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * S
      const y = r * S
      const d = Math.hypot(x + S / 2 - ox, y + S / 2 - oy) / maxD
      // дальние — первыми, логотип — последним
      const t = FLY + (1 - d) * ASSEMBLE + Math.random() * 400
      let p: P | null = null
      let sx = 0
      let sy = 0
      if (Math.random() < 0.5) {
        // частица прилетает «снизу и снаружи» — как будто обратно поднимается то, что осыпалось
        const ang = Math.atan2(y - oy, x - ox) + (Math.random() - 0.5) * 1.2
        const dist = 60 + Math.random() * 160
        sx = Math.cos(ang) * dist
        sy = Math.sin(ang) * dist + 70 + Math.random() * 90
        p = { x: 0, y: 0, vx: 0, vy: 0, ch: Math.random() < 0.6 ? CHARS[Math.floor(Math.random() * CHARS.length)] : null,
          c: T.p[Math.floor(Math.random() * T.p.length)], born: 0, s: 8 + Math.random() * 10 }
      }
      cells.push({ x, y, t, done: false, p, sx, sy })
    }
  }

  const frame = (now: number) => {
    // ждём, пока откроется страница портала (адрес сменился) + чуть-чуть, чтобы она отрисовалась
    if (!t0) {
      ctx.globalAlpha = 1
      ctx.fillStyle = T.bg
      ctx.fillRect(0, 0, W, H)
      if (!ready && location.pathname !== from) ready = now
      if ((ready && now - ready > 350) || now - start > WAIT_MAX) {
        prepare()
        t0 = now
      }
      raf = requestAnimationFrame(frame)
      return
    }
    const t = now - t0
    ctx.clearRect(0, 0, W, H)
    // ещё не собранные квадратики — цветом фона презентации
    ctx.globalAlpha = 1
    ctx.fillStyle = T.bg
    let left = 0
    for (const cell of cells) {
      if (!cell.done && t >= cell.t) cell.done = true
      if (!cell.done) { ctx.fillRect(cell.x, cell.y, S + 1, S + 1); left++ }
    }
    // частицы летят к своим квадратикам (замедляясь у цели) и гаснут, когда долетели
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const cell of cells) {
      const p = cell.p
      if (!p) continue
      const k = (t - (cell.t - FLY)) / FLY
      if (k < 0 || k > 1.15) continue
      const e = 1 - Math.pow(1 - Math.min(1, k), 3)
      const cx = cell.x + S / 2
      const cy = cell.y + S / 2
      p.x = cx + cell.sx * (1 - e)
      p.y = cy + cell.sy * (1 - e)
      ctx.globalAlpha = k < 0.2 ? k / 0.2 : k > 1 ? Math.max(0, 1 - (k - 1) / 0.15) : 1
      ctx.fillStyle = p.c
      if (p.ch) {
        ctx.font = `700 ${p.s + 4}px ui-monospace, Menlo, monospace`
        ctx.fillText(p.ch, p.x, p.y)
      } else ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s * 0.7, p.s * 0.7)
    }
    // всё собрано — короткий «сбой», как будто страница включилась
    if (!left && !glitchAt) {
      glitchAt = now
      html.classList.add('pz-glitch')
    }
    if (glitchAt && now - glitchAt > 250) {
      remove()
      setTimeout(() => html.classList.remove('pz-glitch'), 350)
      return
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  // страховка: что бы ни случилось — убрать покрытие
  setTimeout(() => {
    cancelAnimationFrame(raf)
    remove()
    html.classList.remove('pz-glitch')
  }, WAIT_MAX + FLY + ASSEMBLE + 2500)
}
