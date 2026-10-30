'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, Moon, RotateCcw, Sparkles, Sun, Gem, Palette, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import {
  ACCENT_SWATCHES,
  DEFAULT_CUSTOM,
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
    sub: 'Выбор применяется ко всему порталу и чатам сразу и сохраняется в вашем профиле.',
    presets: {
      'narxoz-x': ['Нархоз', 'Фирменная анимация, красный акцент'],
      emerald: ['Изумруд', 'Та же анимация в изумрудном цвете'],
      dark: ['Тёмный', 'Строгий тёмный фон с микро-сеткой'],
      light: ['Светлый', 'Чистый светлый стиль'],
      custom: ['Свой фон', 'Цвет, градиент или фото'],
    },
    mode: 'Тип фона', modes: { solid: 'Цвет', gradient: 'Градиент', image: 'Фото' },
    color: 'Цвет', color2: 'Второй цвет', angle: 'Угол градиента',
    upload: 'Загрузить фото', removePhoto: 'Убрать фото', photoHint: 'JPG, PNG или WebP, до 3 МБ',
    blur: 'Размытие', dim: 'Затемнение', pattern: 'Узор',
    patterns: { none: 'Нет', dots: 'Точки', grid: 'Сетка', x: 'X' },
    glow: 'Свечение акцента', accent: 'Цвет акцента (кнопки, ссылки, выделения)',
    reset: 'Сбросить', saving: 'Сохранение...', saved: 'Сохранено ✓',
    errSave: 'Не удалось сохранить: ', errPhoto: 'Фото: только JPG, PNG или WebP до 3 МБ', errUpload: 'Не удалось загрузить фото: ',
  },
  kk: {
    title: 'Портал фоны мен түстері',
    sub: 'Таңдау бүкіл порталға және чаттарға бірден қолданылады және профильде сақталады.',
    presets: {
      'narxoz-x': ['Нархоз', 'Брендтік анимация, қызыл акцент'],
      emerald: ['Изумруд', 'Сол анимация изумруд түсінде'],
      dark: ['Қараңғы', 'Микро-торлы қатаң қараңғы фон'],
      light: ['Жарық', 'Таза жарық стиль'],
      custom: ['Өз фоным', 'Түс, градиент немесе фото'],
    },
    mode: 'Фон түрі', modes: { solid: 'Түс', gradient: 'Градиент', image: 'Фото' },
    color: 'Түс', color2: 'Екінші түс', angle: 'Градиент бұрышы',
    upload: 'Фото жүктеу', removePhoto: 'Фотоны алып тастау', photoHint: 'JPG, PNG немесе WebP, 3 МБ дейін',
    blur: 'Бұлдырату', dim: 'Күңгірттеу', pattern: 'Өрнек',
    patterns: { none: 'Жоқ', dots: 'Нүктелер', grid: 'Тор', x: 'X' },
    glow: 'Акцент жарқылы', accent: 'Акцент түсі (батырмалар, сілтемелер)',
    reset: 'Қалпына келтіру', saving: 'Сақталуда...', saved: 'Сақталды ✓',
    errSave: 'Сақтау мүмкін болмады: ', errPhoto: 'Фото: тек JPG, PNG немесе WebP, 3 МБ дейін', errUpload: 'Фото жүктелмеді: ',
  },
  en: {
    title: 'Portal background and colors',
    sub: 'Your choice applies to the whole portal and chats right away and is saved in your profile.',
    presets: {
      'narxoz-x': ['Narxoz', 'Signature animation, red accent'],
      emerald: ['Emerald', 'The same animation in emerald'],
      dark: ['Dark', 'Strict dark background with a micro grid'],
      light: ['Light', 'Clean light style'],
      custom: ['Custom', 'Color, gradient or photo'],
    },
    mode: 'Background type', modes: { solid: 'Color', gradient: 'Gradient', image: 'Photo' },
    color: 'Color', color2: 'Second color', angle: 'Gradient angle',
    upload: 'Upload photo', removePhoto: 'Remove photo', photoHint: 'JPG, PNG or WebP, up to 3 MB',
    blur: 'Blur', dim: 'Dimming', pattern: 'Pattern',
    patterns: { none: 'None', dots: 'Dots', grid: 'Grid', x: 'X' },
    glow: 'Accent glow', accent: 'Accent color (buttons, links, highlights)',
    reset: 'Reset', saving: 'Saving...', saved: 'Saved ✓',
    errSave: 'Could not save: ', errPhoto: 'Photo: JPG, PNG or WebP up to 3 MB only', errUpload: 'Could not upload photo: ',
  },
} as const

const PRESETS: { id: BackgroundType; icon: typeof Sparkles; style: React.CSSProperties; light?: boolean }[] = [
  { id: 'narxoz-x', icon: Sparkles, style: { background: 'linear-gradient(135deg,#6e0f1e,#18080a 60%,#0c0a0b)' } },
  { id: 'emerald', icon: Gem, style: { background: 'linear-gradient(135deg,#0b6b4d,#06150f 60%,#08130e)' } },
  { id: 'dark', icon: Moon, style: { background: '#0d0d0e' } },
  { id: 'light', icon: Sun, style: { background: '#f4f5f7' }, light: true },
  { id: 'custom', icon: Palette, style: {} },
]

export default function BackgroundSelector({
  userId,
  initialBg = 'narxoz-x',
  initialSettings = {},
}: {
  userId: string
  initialBg?: BackgroundType
  initialSettings?: BgSettings
}) {
  const { lang } = useI18n()
  const x = TEXT[lang] ?? TEXT.ru
  const [type, setType] = useState<BackgroundType>(initialBg)
  const [settings, setSettings] = useState<BgSettings>(initialSettings)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cur = { ...DEFAULT_CUSTOM, ...settings }

  // применить сразу ко всему порталу и сохранить с небольшой задержкой
  function commit(nextType: BackgroundType, nextSettings: BgSettings) {
    setType(nextType)
    setSettings(nextSettings)
    window.dispatchEvent(new CustomEvent('portal-bg-change', { detail: { type: nextType, settings: nextSettings } }))
    setStatus('saving')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      const { error: err } = await createClient()
        .from('profiles')
        .update({ chat_background: nextType, bg_settings: nextSettings })
        .eq('id', userId)
      if (err) { setStatus('error'); setError(x.errSave + err.message) }
      else { setStatus('saved'); setError(null) }
    }, 500)
  }
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  // светлый/тёмный интерфейс подстраивается под тон выбранного фона
  function syncTheme(t: BackgroundType, s: BgSettings) {
    let dark: boolean | null = null
    if (t === 'dark') dark = true
    else if (t === 'light') dark = false
    else if (t === 'custom') {
      const c = { ...DEFAULT_CUSTOM, ...s }
      if (c.mode !== 'image') {
        const tone = c.mode === 'gradient' ? rgbToHex(mix(hexToRgb(c.color), hexToRgb(c.color2), 0.5)) : c.color
        dark = isDarkColor(tone) || c.dim >= 50
      }
    }
    if (dark === null) return
    const now = document.documentElement.dataset.theme === 'dark'
    if (now !== dark) setUiTheme(dark ? 'dark' : 'light')
  }

  function pick(id: BackgroundType) {
    const next = id === 'custom' && Object.keys(settings).length === 0 ? { ...DEFAULT_CUSTOM } : settings
    commit(id, next)
    syncTheme(id, next)
  }

  function patch(p: Partial<BgSettings>) {
    const next = { ...cur, ...p }
    commit('custom', next)
    if ('color' in p || 'color2' in p || 'mode' in p || 'dim' in p) syncTheme('custom', next)
  }

  async function onFile(file: File | null) {
    if (!file) return
    setError(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError(x.errPhoto); return
    }
    setUploading(true)
    const supabase = createClient()
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${userId}/bg-${crypto.randomUUID()}.${ext}`
    const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    setUploading(false)
    if (upErr) { setError(x.errUpload + upErr.message); return }
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
    patch({ mode: 'image', image: url, dim: cur.dim || 25 })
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
        <span className="text-xs shrink-0" style={{ color: status === 'error' ? '#C62828' : 'var(--color-primary)' }}>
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
              className="relative overflow-hidden rounded-xl border text-left p-3 min-h-[5.5rem] flex flex-col justify-between transition-all"
              style={{
                ...p.style,
                borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                boxShadow: active ? '0 0 0 2px var(--color-primary)' : undefined,
                color: p.light ? '#1C1B1A' : '#fff',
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
            <span className={label}>{x.mode}</span>
            <div className="flex gap-2 flex-wrap">
              {(['solid', 'gradient', 'image'] as BgMode[]).map((m) => (
                <button key={m} type="button" onClick={() => patch({ mode: m })}
                  className="px-3 py-1.5 rounded-full text-xs font-medium border" style={chip(cur.mode === m)}>
                  {x.modes[m]}
                </button>
              ))}
            </div>
          </div>

          {cur.mode !== 'image' && (
            <div className="flex flex-wrap gap-4">
              <ColorField label={x.color} value={cur.color} onChange={(v) => patch({ color: v })} />
              {cur.mode === 'gradient' && <ColorField label={x.color2} value={cur.color2} onChange={(v) => patch({ color2: v })} />}
            </div>
          )}
          {cur.mode === 'gradient' && (
            <Slider label={`${x.angle}: ${cur.angle}°`} min={0} max={360} step={5} value={cur.angle} onChange={(v) => patch({ angle: v })} />
          )}

          {cur.mode === 'image' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer px-3 py-2 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
                  <ImagePlus size={16} /> {uploading ? '...' : x.upload}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading}
                    onChange={(e) => { void onFile(e.target.files?.[0] ?? null); e.target.value = '' }} />
                </label>
                {cur.image && (
                  <button type="button" onClick={() => patch({ image: undefined, mode: 'gradient' })}
                    className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
                    <Trash2 size={15} /> {x.removePhoto}
                  </button>
                )}
                <span className="text-xs text-gray-400">{x.photoHint}</span>
              </div>
              <Slider label={`${x.blur}: ${cur.blur}px`} min={0} max={20} step={1} value={cur.blur} onChange={(v) => patch({ blur: v })} />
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
            <input type="checkbox" checked={cur.glow} onChange={(e) => patch({ glow: e.target.checked })} /> {x.glow}
          </label>

          <div>
            <span className={label}>{x.accent}</span>
            <div className="flex items-center gap-2 flex-wrap">
              {ACCENT_SWATCHES.map((c) => (
                <button key={c} type="button" onClick={() => patch({ accent: c })} aria-label={c}
                  className="w-8 h-8 rounded-full border-2 transition-transform hover:scale-110"
                  style={{ background: c, borderColor: cur.accent.toLowerCase() === c.toLowerCase() ? 'var(--color-ink)' : 'transparent' }} />
              ))}
              <input type="color" value={cur.accent} onChange={(e) => isHex(e.target.value) && patch({ accent: e.target.value })}
                aria-label={x.accent} className="w-8 h-8 rounded-full border-0 p-0 bg-transparent cursor-pointer" />
            </div>
          </div>

          <button type="button" onClick={() => { const d = { ...DEFAULT_CUSTOM }; commit('custom', d); syncTheme('custom', d) }}
            className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
            <RotateCcw size={14} /> {x.reset}
          </button>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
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
