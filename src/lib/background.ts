// Настройки фона и цветовой акцент портала. Хранятся в profiles.chat_background (пресет)
// и profiles.bg_settings (тонкая настройка), применяются ко всему порталу сразу.

export type BackgroundType = 'narxoz-x' | 'emerald' | 'dark' | 'light' | 'custom'
export const BG_TYPES: BackgroundType[] = ['narxoz-x', 'emerald', 'dark', 'light', 'custom']

export type BgMode = 'solid' | 'gradient' | 'image'
export type BgPattern = 'none' | 'dots' | 'grid' | 'x'

export type BgSettings = {
  accent?: string // цвет акцента интерфейса (кнопки, ссылки) для пресета «свой»
  mode?: BgMode
  color?: string
  color2?: string
  angle?: number // 0..360 для градиента
  image?: string // публичный адрес картинки
  dim?: number // затемнение 0..70 %
  blur?: number // размытие картинки 0..20 px
  pattern?: BgPattern
  glow?: boolean // мягкие цветные пятна акцента
  tone?: 'dark' | 'light' // яркость фото, считается при загрузке — чтобы текст на фоне оставался читаемым
}

export const DEFAULT_CUSTOM: Required<Omit<BgSettings, 'image' | 'tone'>> & { image?: string; tone?: 'dark' | 'light' } = {
  accent: '#7C3AED',
  mode: 'gradient',
  color: '#1E1B4B',
  color2: '#4C1D95',
  angle: 135,
  dim: 0,
  blur: 0,
  pattern: 'dots',
  glow: true,
}

// Акцент по умолчанию у каждого пресета. null — исходные цвета портала без подмены.
export const PRESET_ACCENT: Record<BackgroundType, string | null> = {
  'narxoz-x': null,
  emerald: '#0E9F6E',
  dark: null,
  light: null,
  custom: null,
}

export const ACCENT_SWATCHES = ['#C41230', '#0E9F6E', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#475569']

// Готовые градиенты для «своего» фона: цвета + подходящий акцент — в один клик
export const GRADIENT_PRESETS: { id: string; color: string; color2: string; angle: number; accent: string }[] = [
  { id: 'night', color: '#1E1B4B', color2: '#4C1D95', angle: 135, accent: '#7C3AED' },
  { id: 'ocean', color: '#0C4A6E', color2: '#0891B2', angle: 160, accent: '#0891B2' },
  { id: 'sunset', color: '#7C2D12', color2: '#DB2777', angle: 120, accent: '#EA580C' },
  { id: 'forest', color: '#052E16', color2: '#15803D', angle: 150, accent: '#0E9F6E' },
  { id: 'graphite', color: '#111827', color2: '#374151', angle: 180, accent: '#2563EB' },
  { id: 'peach', color: '#FDE68A', color2: '#FBCFE8', angle: 135, accent: '#DB2777' },
  { id: 'mint', color: '#D1FAE5', color2: '#BAE6FD', angle: 135, accent: '#0E9F6E' },
  { id: 'cream', color: '#FAF7F2', color2: '#EDE4D6', angle: 180, accent: '#C41230' },
]

const HEX = /^#[0-9a-fA-F]{6}$/

export function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX.test(v)
}

export function normalizeType(v: unknown): BackgroundType {
  return BG_TYPES.includes(v as BackgroundType) ? (v as BackgroundType) : 'narxoz-x'
}

const clamp = (n: unknown, min: number, max: number, d: number) => {
  const x = typeof n === 'number' && Number.isFinite(n) ? n : d
  return Math.min(max, Math.max(min, x))
}

// Приводит любые данные из БД к безопасному набору настроек
export function normalizeSettings(raw: unknown): BgSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: BgSettings = {}
  if (isHex(r.accent)) out.accent = r.accent
  if (r.mode === 'solid' || r.mode === 'gradient' || r.mode === 'image') out.mode = r.mode
  if (isHex(r.color)) out.color = r.color
  if (isHex(r.color2)) out.color2 = r.color2
  if (typeof r.angle === 'number') out.angle = clamp(r.angle, 0, 360, 135)
  if (typeof r.image === 'string' && /^https?:\/\/[^\s"'()\\<>]+$/.test(r.image) && r.image.length < 500) out.image = r.image
  if (typeof r.dim === 'number') out.dim = clamp(r.dim, 0, 70, 0)
  if (typeof r.blur === 'number') out.blur = clamp(r.blur, 0, 20, 0)
  if (r.pattern === 'none' || r.pattern === 'dots' || r.pattern === 'grid' || r.pattern === 'x') out.pattern = r.pattern
  if (typeof r.glow === 'boolean') out.glow = r.glow
  if (r.tone === 'dark' || r.tone === 'light') out.tone = r.tone
  return out
}

// ---------- цвет ----------
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export function rgbToHex([r, g, b]: [number, number, number]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
}
export function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
export const lighten = (c: [number, number, number], t: number) => mix(c, [255, 255, 255], t)
export const darken = (c: [number, number, number], t: number) => mix(c, [0, 0, 0], t)
export const rgba = (c: [number, number, number], a: number) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`

function luminance([r, g, b]: [number, number, number]) {
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export function contrastWithWhite(c: [number, number, number]) {
  return 1.05 / (luminance(c) + 0.05)
}
export function isDarkColor(hex: string) {
  return luminance(hexToRgb(hex)) < 0.35
}

// Акцент для кнопок: белый текст на нём должен читаться (контраст не меньше 4.5)
export function readableAccent(hex: string): [number, number, number] {
  let c = hexToRgb(hex)
  for (let i = 0; i < 12 && contrastWithWhite(c) < 4.5; i++) c = darken(c, 0.1)
  return c
}

// Применяет акцент ко всему интерфейсу: переменные читают кнопки, ссылки, выделения.
// null — вернуть исходные цвета портала.
export function applyAccent(accent: string | null) {
  const root = document.documentElement
  const keys = ['--color-primary', '--color-primary-dark', '--tint-red']
  if (!accent) {
    keys.forEach((k) => root.style.removeProperty(k))
    return
  }
  const main = readableAccent(accent)
  root.style.setProperty('--color-primary', rgbToHex(main))
  root.style.setProperty('--color-primary-dark', rgbToHex(darken(main, 0.25)))
  root.style.setProperty('--tint-red', rgba(main, 0.14))
}

export function effectiveAccent(type: BackgroundType, s: BgSettings): string | null {
  if (type === 'custom') return s.accent ?? DEFAULT_CUSTOM.accent
  return PRESET_ACCENT[type]
}

// Тон фона: тёмный, светлый или «как тема» (null) — для подписей, которые лежат прямо на фоне
export function bgTone(type: BackgroundType, s: BgSettings): 'dark' | 'light' | null {
  if (type === 'dark') return 'dark'
  if (type === 'light') return 'light'
  if (type !== 'custom') return null
  const c = { ...DEFAULT_CUSTOM, ...s }
  // фото: тон известен с загрузки; сильное затемнение делает любое фото тёмным
  if (c.mode === 'image') return c.dim >= 40 ? 'dark' : c.tone ?? null
  const tone = c.mode === 'gradient' ? rgbToHex(mix(hexToRgb(c.color), hexToRgb(c.color2), 0.5)) : c.color
  return isDarkColor(tone) || c.dim >= 50 ? 'dark' : 'light'
}

// Переключает светлую/тёмную тему интерфейса так же, как кнопка-луна, и сообщает кнопке
export function setUiTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme
  document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`
  window.dispatchEvent(new Event('portal-theme-change'))
}
