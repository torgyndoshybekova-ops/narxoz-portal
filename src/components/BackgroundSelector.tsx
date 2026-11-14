'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, Moon, RotateCcw, Sparkles, Sun, Gem, Palette, Trash2, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import {
  ACCENT_SWATCHES,
  DEFAULT_CUSTOM,
  GRADIENT_PRESETS,
  hexToRgb,
  isDarkColor,
  isHex,
  mix,
  rgbToHex,
  setUiTheme,
  type BackgroundType,
  type BgMode,
  type BgPattern,
  type BgSettings,
} from '@/lib/background'

export type { BackgroundType } from '@/lib/background'

const TEXT = {
  ru: {
    title: 'Фон и цвета портала',
    sub: 'Меняется сразу во всём портале и чатах и сохраняется в профиле.',
    presets: {
      'narxoz-x': ['Нархоз', 'Фирменная анимация, красный акцент'],
      emerald: ['Изумруд', 'Та же анимация в изумрудном цвете'],
      dark: ['Тёмный', 'Строгий тёмный фон с микро-сеткой'],
      light: ['Светлый', 'Чистый светлый стиль'],
      custom: ['Свой фон', 'Цвет, градиент или фото'],
    },
    ready: 'Готовые градиенты',
    mode: 'Тип фона', modes: { solid: 'Цвет', gradient: 'Градиент', image: 'Фото' },
    color: 'Цвет', color2: 'Второй цвет', angle: 'Угол градиента',
    upload: 'Загрузить фото', replace: 'Заменить фото', removePhoto: 'Убрать фото',
    photoHint: 'JPG, PNG или WebP до 10 МБ — уменьшим и сожмём сами',
    photoEmpty: 'Выберите фото — до загрузки остаётся текущий фон',
    blur: 'Размытие', dim: 'Затемнение', pattern: 'Узор',
    patterns: { none: 'Нет', dots: 'Точки', grid: 'Сетка', x: 'X' },
    glow: 'Свечение акцента', accent: 'Цвет акцента (кнопки, ссылки, выделения)',
    reset: 'Сбросить настройки', saving: 'Сохранение…', saved: 'Сохранено ✓',
    errSave: 'Не удалось сохранить фон', errPhoto: 'Нужна картинка JPG, PNG или WebP до 10 МБ', errUpload: 'Не удалось загрузить фото',
  },
  kk: {
    title: 'Портал фоны мен түстері',
    sub: 'Бүкіл порталда және чаттарда бірден өзгереді және профильде сақталады.',
    presets: {
      'narxoz-x': ['Нархоз', 'Брендтік анимация, қызыл акцент'],
      emerald: ['Изумруд', 'Сол анимация изумруд түсінде'],
      dark: ['Қараңғы', 'Микро-торлы қатаң қараңғы фон'],
      light: ['Жарық', 'Таза жарық стиль'],
      custom: ['Өз фоным', 'Түс, градиент немесе фото'],
    },
    ready: 'Дайын градиенттер',
    mode: 'Фон түрі', modes: { solid: 'Түс', gradient: 'Градиент', image: 'Фото' },
    color: 'Түс', color2: 'Екінші түс', angle: 'Градиент бұрышы',
    upload: 'Фото жүктеу', replace: 'Фотоны ауыстыру', removePhoto: 'Фотоны алып тастау',
    photoHint: 'JPG, PNG немесе WebP, 10 МБ дейін — өзіміз кішірейтеміз',
    photoEmpty: 'Фото таңдаңыз — жүктелгенге дейін қазіргі фон қалады',
    blur: 'Бұлдырату', dim: 'Күңгірттеу', pattern: 'Өрнек',
    patterns: { none: 'Жоқ', dots: 'Нүктелер', grid: 'Тор', x: 'X' },
    glow: 'Акцент жарқылы', accent: 'Акцент түсі (батырмалар, сілтемелер)',
    reset: 'Баптауларды қалпына келтіру', saving: 'Сақталуда…', saved: 'Сақталды ✓',
    errSave: 'Фонды сақтау мүмкін болмады', errPhoto: 'JPG, PNG немесе WebP сурет керек, 10 МБ дейін', errUpload: 'Фото жүктелмеді',
  },
  en: {
    title: 'Portal background and colors',
    sub: 'Changes the whole portal and chats right away and is saved in your profile.',
    presets: {
      'narxoz-x': ['Narxoz', 'Signature animation, red accent'],
      emerald: ['Emerald', 'The same animation in emerald'],
      dark: ['Dark', 'Strict dark background with a micro grid'],
      light: ['Light', 'Clean light style'],
      custom: ['Custom', 'Color, gradient or photo'],
    },
    ready: 'Ready-made gradients',
    mode: 'Background type', modes: { solid: 'Color', gradient: 'Gradient', image: 'Photo' },
    color: 'Color', color2: 'Second color', angle: 'Gradient angle',
    upload: 'Upload photo', replace: 'Replace photo', removePhoto: 'Remove photo',
    photoHint: 'JPG, PNG or WebP up to 10 MB — we resize and compress it',
    photoEmpty: 'Pick a photo — the current background stays until it uploads',
    blur: 'Blur', dim: 'Dimming', pattern: 'Pattern',
    patterns: { none: 'None', dots: 'Dots', grid: 'Grid', x: 'X' },
    glow: 'Accent glow', accent: 'Accent color (buttons, links, highlights)',
    reset: 'Reset settings', saving: 'Saving…', saved: 'Saved ✓',
    errSave: 'Could not save the background', errPhoto: 'A JPG, PNG or WebP image up to 10 MB is needed', errUpload: 'Could not upload the photo',
  },
} as const

const PRESETS: { id: BackgroundType; icon: typeof Sparkles; style: React.CSSProperties; light?: boolean }[] = [
  { id: 'narxoz-x', icon: Sparkles, style: { background: 'linear-gradient(135deg,#6e0f1e,#18080a 60%,#0c0a0b)' } },
  { id: 'emerald', icon: Gem, style: { background: 'linear-gradient(135deg,#0b6b4d,#06150f 60%,#08130e)' } },
  { id: 'dark', icon: Moon, style: { background: '#0d0d0e' } },
  { id: 'light', icon: Sun, style: { background: '#f4f5f7' }, light: true },
  { id: 'custom', icon: Palette, style: {} },
]

const MAX_IN = 10 * 1024 * 1024 // исходное фото — до 10 МБ
const MAX_SIDE = 2560 // больше экрану не нужно

// Уменьшаем фото в браузере до 2560 px по большей стороне и сжимаем в WebP/JPEG,
// заодно считаем среднюю яркость — светлое фото или тёмное (для читаемости текста).
async function prepareImage(file: File): Promise<{ blob: Blob; ext: string; tone: 'dark' | 'light' }> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * k)
  const h = Math.round(bmp.height * k)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, w, h)
  // яркость по уменьшенной копии 32×32
  const probe = document.createElement('canvas')
  probe.width = 32
  probe.height = 32
  const pctx = probe.getContext('2d')!
  pctx.drawImage(bmp, 0, 0, 32, 32)
  const d = pctx.getImageData(0, 0, 32, 32).data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  const tone = sum / (d.length / 4) < 140 ? 'dark' : 'light'
  bmp.close()
  const toBlob = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.85))
  const webp = await toBlob('image/webp')
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp', tone }
  const jpg = await toBlob('image/jpeg')
  if (!jpg) throw new Error('encode')
  return { blob: jpg, ext: 'jpg', tone }
}

// путь файла в бакете avatars по публичной ссылке — только своё фото фона
function ownBgPath(url: string | undefined, userId: string) {
  const m = url?.match(/\/storage\/v1\/object\/public\/avatars\/(.+)$/)
  const p = m ? decodeURIComponent(m[1]) : null
  return p && p.startsWith(`${userId}/bg-`) ? p : null
}

// сетевые сбои («Failed to fetch») человеку ничего не говорят — показываем только общую фразу
const detail = (m: string, t: Parameters<typeof dbMsg>[1]) => (/fetch|network|load failed/i.test(m) ? '' : `: ${dbMsg(m, t)}`)

export default function BackgroundSelector({
  userId,
  initialBg = 'narxoz-x',
  initialSettings = {},
}: {
  userId: string
  initialBg?: BackgroundType
  initialSettings?: BgSettings
}) {
  const { lang, t } = useI18n()
  const x = TEXT[lang] ?? TEXT.ru
  const [type, setType] = useState<BackgroundType>(initialBg)
  const [settings, setSettings] = useState<BgSettings>(initialSettings)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  // «Фото» выбрано, но снимок ещё не загружен — фон портала пока не меняем
  const [photoPending, setPhotoPending] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<{ type: BackgroundType; settings: BgSettings } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const cur = { ...DEFAULT_CUSTOM, ...settings }
  const shownMode: BgMode = photoPending ? 'image' : cur.mode

  const save = useCallback(async () => {
    const p = pending.current
    if (!p) return
    pending.current = null
    const { error: err } = await createClient().from('profiles').update({ chat_background: p.type, bg_settings: p.settings }).eq('id', userId)
    if (err) { setStatus('error'); setError(x.errSave + detail(err.message, t)) }
    else { setStatus('saved'); setError(null) }
  }, [userId, x.errSave, t])

  // применить сразу ко всему порталу и сохранить с небольшой задержкой (ползунки шлют много изменений)
  function commit(nextType: BackgroundType, nextSettings: BgSettings) {
    setType(nextType)
    setSettings(nextSettings)
    window.dispatchEvent(new CustomEvent('portal-bg-change', { detail: { type: nextType, settings: nextSettings } }))
    setStatus('saving')
    pending.current = { type: nextType, settings: nextSettings }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void save(), 500)
  }
  // ушли со страницы раньше, чем сработал таймер, — сохраняем сразу, а не теряем выбор
  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    void save()
  }, [save])

  // светлый/тёмный интерфейс подстраивается под тон выбранного фона
  function syncTheme(tp: BackgroundType, s: BgSettings) {
    let dark: boolean | null = null
    if (tp === 'dark') dark = true
    else if (tp === 'light') dark = false
    else if (tp === 'custom') {
      const c = { ...DEFAULT_CUSTOM, ...s }
      if (c.mode === 'image') dark = c.dim >= 40 ? true : c.tone ? c.tone === 'dark' : null
      else {
        const tone = c.mode === 'gradient' ? rgbToHex(mix(hexToRgb(c.color), hexToRgb(c.color2), 0.5)) : c.color
        dark = isDarkColor(tone) || c.dim >= 50
      }
    }
    if (dark === null) return
    const now = document.documentElement.dataset.theme === 'dark'
    if (now !== dark) setUiTheme(dark ? 'dark' : 'light')
  }

  function pick(id: BackgroundType) {
    setPhotoPending(false)
    const next = id === 'custom' && Object.keys(settings).length === 0 ? { ...DEFAULT_CUSTOM } : settings
    commit(id, next)
    syncTheme(id, next)
  }

  function patch(p: Partial<BgSettings>) {
    const next = { ...cur, ...p }
    commit('custom', next)
    if ('color' in p || 'color2' in p || 'mode' in p || 'dim' in p || 'tone' in p) syncTheme('custom', next)
  }

  function chooseMode(m: BgMode) {
    // фото без снимка не включаем: сначала загрузка, до неё фон остаётся прежним
    if (m === 'image' && !cur.image) {
      setPhotoPending(true)
      fileRef.current?.click()
      return
    }
    setPhotoPending(false)
    patch({ mode: m })
  }

  async function removeOld(url: string | undefined) {
    const old = ownBgPath(url, userId)
    if (old) await createClient().storage.from('avatars').remove([old]).catch(() => {})
  }

  async function onFile(file: File | null) {
    if (!file) return
    setError(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_IN) {
      setError(x.errPhoto); return
    }
    setUploading(true)
    try {
      const { blob, ext, tone } = await prepareImage(file)
      const supabase = createClient()
      const path = `${userId}/bg-${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, blob, { contentType: blob.type })
      if (upErr) { setError(x.errUpload + detail(upErr.message, t)); return }
      const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
      const prev = cur.image
      setPhotoPending(false)
      patch({ mode: 'image', image: url, tone, dim: cur.dim || 25 })
      await removeOld(prev) // прежнее фото фона больше не нужно
    } catch {
      setError(x.errUpload)
    } finally {
      setUploading(false)
    }
  }

  async function removePhoto() {
    const prev = cur.image
    setPhotoPending(false)
    patch({ image: undefined, tone: undefined, mode: 'gradient' })
    await removeOld(prev)
  }

  const label = 'block text-xs font-medium text-gray-500 mb-1.5'
  const chip = (active: boolean): React.CSSProperties =>
    active
      ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }
      : { borderColor: 'var(--color-border)' }

  return (
    <div className="rounded-xl border p-5 space-y-5 shadow-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-sm">{x.title}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{x.sub}</p>
        </div>
        <span className="text-xs shrink-0" style={{ color: status === 'error' ? '#C62828' : 'var(--color-primary)' }} aria-live="polite">
          {status === 'saving' ? x.saving : status === 'saved' ? x.saved : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {PRESETS.map((p) => {
          const Icon = p.icon
          const active = type === p.id
          const [name, desc] = x.presets[p.id]
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => pick(p.id)}
              aria-pressed={active}
              className="relative overflow-hidden rounded-xl border text-left p-3 min-h-[5.5rem] flex flex-col justify-between transition-all hover:-translate-y-0.5"
              style={{
                ...p.style,
                borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                boxShadow: active ? '0 0 0 2px var(--color-primary)' : undefined,
                color: p.light || (p.id === 'custom' && previewIsLight(cur)) ? '#1C1B1A' : '#fff',
              }}
            >
              {p.id === 'custom' && <div className="absolute inset-0 pointer-events-none" style={previewStyle(cur)} />}
              <div className="relative flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold drop-shadow-sm"><Icon size={14} /> {name}</span>
                {active && <span className="w-4 h-4 rounded-full flex items-center justify-center" style={{ background: 'var(--color-primary)', color: '#fff' }}><Check size={10} /></span>}
              </div>
              <p className="relative text-[11px] opacity-80 mt-2 drop-shadow-sm">{desc}</p>
            </button>
          )
        })}
      </div>

      {type === 'custom' && (
        <div className="space-y-4 pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
          <div className="pt-4">
            <span className={label}>{x.ready}</span>
            <div className="flex flex-wrap gap-2">
              {GRADIENT_PRESETS.map((g) => {
                const on = cur.mode === 'gradient' && !photoPending && cur.color.toLowerCase() === g.color.toLowerCase() && cur.color2.toLowerCase() === g.color2.toLowerCase()
                return (
                  <button key={g.id} type="button" aria-label={g.id} aria-pressed={on}
                    onClick={() => { setPhotoPending(false); patch({ mode: 'gradient', color: g.color, color2: g.color2, angle: g.angle, accent: g.accent }) }}
                    className="h-9 w-14 rounded-lg border-2 transition-transform hover:scale-105"
                    style={{ background: `linear-gradient(${g.angle}deg, ${g.color}, ${g.color2})`, borderColor: on ? 'var(--color-primary)' : 'transparent', boxShadow: on ? '0 0 0 2px var(--color-surface) inset' : undefined }} />
                )
              })}
            </div>
          </div>

          <div>
            <span className={label}>{x.mode}</span>
            <div className="flex gap-2 flex-wrap">
              {(['solid', 'gradient', 'image'] as BgMode[]).map((m) => (
                <button key={m} type="button" onClick={() => chooseMode(m)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium border" style={chip(shownMode === m)}>
                  {x.modes[m]}
                </button>
              ))}
            </div>
          </div>

          {shownMode !== 'image' && (
            <div className="flex flex-wrap gap-4">
              <ColorField label={x.color} value={cur.color} onChange={(v) => patch({ color: v })} />
              {shownMode === 'gradient' && <ColorField label={x.color2} value={cur.color2} onChange={(v) => patch({ color2: v })} />}
            </div>
          )}
          {shownMode === 'gradient' && (
            <Slider label={`${x.angle}: ${cur.angle}°`} min={0} max={360} step={5} value={cur.angle} onChange={(v) => patch({ angle: v })} />
          )}

          {/* поле выбора файла — всегда в разметке, чтобы кнопка «Фото» сразу открывала выбор */}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading}
            onChange={(e) => { void onFile(e.target.files?.[0] ?? null); e.target.value = '' }} />

          {shownMode === 'image' && (
            <div className="space-y-3">
              {!cur.image && <p className="text-xs text-gray-500">{x.photoEmpty}</p>}
              <div className="flex items-center gap-2 flex-wrap">
                <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 text-sm px-3 py-2 rounded-md border disabled:opacity-60" style={{ borderColor: 'var(--color-border)' }}>
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} {cur.image ? x.replace : x.upload}
                </button>
                {cur.image && (
                  <button type="button" onClick={() => void removePhoto()}
                    className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
                    <Trash2 size={15} /> {x.removePhoto}
                  </button>
                )}
                <span className="text-xs text-gray-400">{x.photoHint}</span>
              </div>
              {cur.image && <Slider label={`${x.blur}: ${cur.blur}px`} min={0} max={20} step={1} value={cur.blur} onChange={(v) => patch({ blur: v })} />}
            </div>
          )}

          <Slider label={`${x.dim}: ${cur.dim}%`} min={0} max={70} step={5} value={cur.dim} onChange={(v) => patch({ dim: v })} />

          <div>
            <span className={label}>{x.pattern}</span>
            <div className="flex gap-2 flex-wrap">
              {(['none', 'dots', 'grid', 'x'] as BgPattern[]).map((p) => (
                <button key={p} type="button" onClick={() => patch({ pattern: p })}
                  className="px-3 py-1.5 rounded-full text-xs font-medium border" style={chip(cur.pattern === p)}>
                  {x.patterns[p]}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={cur.glow} onChange={(e) => patch({ glow: e.target.checked })} style={{ accentColor: 'var(--color-primary)' }} /> {x.glow}
          </label>

          <div>
            <span className={label}>{x.accent}</span>
            <div className="flex items-center gap-2 flex-wrap">
              {ACCENT_SWATCHES.map((c) => (
                <button key={c} type="button" onClick={() => patch({ accent: c })} aria-label={c} aria-pressed={cur.accent.toLowerCase() === c.toLowerCase()}
                  className="w-8 h-8 rounded-full border-2 transition-transform hover:scale-110"
                  style={{ background: c, borderColor: cur.accent.toLowerCase() === c.toLowerCase() ? 'var(--color-ink)' : 'transparent' }} />
              ))}
              <input type="color" value={cur.accent} onChange={(e) => isHex(e.target.value) && patch({ accent: e.target.value })}
                aria-label={x.accent} className="w-8 h-8 rounded-full border-0 p-0 bg-transparent cursor-pointer" />
            </div>
          </div>

          <button type="button" onClick={() => { const prev = cur.image; const d = { ...DEFAULT_CUSTOM }; setPhotoPending(false); commit('custom', d); syncTheme('custom', d); void removeOld(prev) }}
            className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
            <RotateCcw size={14} /> {x.reset}
          </button>
        </div>
      )}

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="w-9 h-9 rounded-md border p-0.5 cursor-pointer bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
      <span className="text-xs text-gray-500">{label}</span>
    </label>
  )
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-500 mb-1">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" style={{ accentColor: 'var(--color-primary)' }} />
    </label>
  )
}

// Маленькое превью «своего» фона внутри карточки
function previewStyle(s: BgSettings & typeof DEFAULT_CUSTOM): React.CSSProperties {
  if (s.mode === 'image' && s.image) {
    return { backgroundImage: `url("${s.image}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
  }
  if (s.mode === 'gradient') return { background: `linear-gradient(${s.angle}deg, ${s.color}, ${s.color2})` }
  return { background: s.color }
}

// подпись на карточке «Свой фон» — тёмная, если сам фон светлый
function previewIsLight(s: BgSettings & typeof DEFAULT_CUSTOM) {
  if (s.mode === 'image') return s.image ? s.tone === 'light' && s.dim < 40 : false
  const tone = s.mode === 'gradient' ? rgbToHex(mix(hexToRgb(s.color), hexToRgb(s.color2), 0.5)) : s.color
  return !isDarkColor(tone) && s.dim < 50
}
