'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, MapPin, ExternalLink, Star, Lightbulb } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { UNIVERSITIES, CITIES } from '@/lib/universities'

const KEY = 'uni-saved'

export default function UniversityList() {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [city, setCity] = useState<string>('all')
  const [onlySaved, setOnlySaved] = useState(false)
  const [saved, setSaved] = useState<string[]>([])

  // «мой список» — удобство одного браузера, поэтому просто localStorage
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]')
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(v)) setSaved(v.filter((x) => typeof x === 'string'))
    } catch {}
  }, [])
  function toggle(id: string) {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id]
    setSaved(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
  }

  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return UNIVERSITIES.filter(
      (u) =>
        (city === 'all' || u.city === city) &&
        (!onlySaved || saved.includes(u.id)) &&
        (!n || u.name.toLowerCase().includes(n) || u.short.toLowerCase().includes(n) || u.focus.some((f) => f.toLowerCase().includes(n))),
    )
  }, [q, city, onlySaved, saved])

  const chip = (on: boolean) =>
    on ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--tint-amber)' }}>
        <p className="flex items-center gap-2 text-sm font-semibold"><Lightbulb size={16} style={{ color: '#B45309' }} /> {t('uni.tips_title')}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li>{t('uni.tip1')}</li>
          <li>{t('uni.tip2')}</li>
          <li>{t('uni.tip3')}</li>
          <li>{t('uni.tip4')}</li>
        </ul>
      </div>

      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('uni.search')} className="w-full rounded-md border py-2 pl-9 pr-3 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} />
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <button type="button" onClick={() => setCity('all')} className="shrink-0 rounded-full border px-3 py-1 text-sm font-medium" style={chip(city === 'all')}>{t('uni.all')}</button>
        {CITIES.map((c) => (
          <button key={c} type="button" onClick={() => setCity(c)} className="shrink-0 rounded-full border px-3 py-1 text-sm font-medium" style={chip(city === c)}>{t(`uni.city_${c}` as 'uni.city_almaty')}</button>
        ))}
        <button type="button" onClick={() => setOnlySaved((v) => !v)} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium" style={chip(onlySaved)}>
          <Star size={13} /> {t('uni.saved_n', { n: saved.length })}
        </button>
      </div>

      {list.length === 0 && <p className="py-8 text-center text-sm text-gray-400">{onlySaved ? t('uni.saved_empty') : t('uni.empty')}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {list.map((u) => {
          const on = saved.includes(u.id)
          return (
            <article key={u.id} className="flex flex-col rounded-2xl border p-4" style={{ borderColor: u.own ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-surface)' }}>
              <div className="flex items-start gap-3">
                <div className="flex h-11 min-w-[44px] shrink-0 items-center justify-center rounded-xl px-1.5 text-[10.5px] font-bold" style={{ background: u.own ? 'var(--color-primary)' : 'var(--tint-neutral)', color: u.own ? '#fff' : 'var(--color-ink)' }}>
                  {u.short}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold leading-snug">{u.name}</h2>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><MapPin size={12} /> {t(`uni.city_${u.city}` as 'uni.city_almaty')}</p>
                </div>
                <button type="button" onClick={() => toggle(u.id)} aria-pressed={on} aria-label={t('uni.save')} className="rounded-full p-1.5" style={{ color: on ? '#D97706' : '#9CA3AF' }}>
                  <Star size={18} fill={on ? 'currentColor' : 'none'} />
                </button>
              </div>
              {u.own && <p className="mt-2 text-xs font-medium" style={{ color: 'var(--color-primary)' }}>{t('uni.own')}</p>}
              <div className="mt-3 flex flex-wrap gap-1">
                {u.focus.map((f) => <span key={f} className="rounded-full px-2 py-0.5 text-[11px]" style={{ background: 'var(--color-bg)' }}>{f}</span>)}
              </div>
              <a href={u.site} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                {t('uni.site')} <ExternalLink size={13} />
              </a>
            </article>
          )
        })}
      </div>
      <p className="text-xs text-gray-400">{t('uni.disclaimer')}</p>
    </div>
  )
}
