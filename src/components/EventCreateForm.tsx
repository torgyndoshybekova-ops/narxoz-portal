'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ImagePlus, Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { EVENT_KINDS, KIND, type EventKind } from '@/lib/eventKinds'

const EMOJIS = ['🎉', '🎓', '⚽', '🎭', '🎤', '📚', '🏆', '🤝']

// Текущее местное время в формате для datetime-local
function localNow() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

export type PostableCommunity = { id: string; name: string; emoji: string }

export default function EventCreateForm({
  userId,
  communities = [],
  canPersonal = true,
  fixedCommunityId,
}: {
  userId: string
  communities?: PostableCommunity[]
  canPersonal?: boolean
  fixedCommunityId?: string
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [emoji, setEmoji] = useState('🎉')
  const [kind, setKind] = useState<EventKind>('other')
  const [capacity, setCapacity] = useState('')
  const [communityId, setCommunityId] = useState<string>(fixedCommunityId ?? (canPersonal ? '' : communities[0]?.id ?? ''))
  const [busy, setBusy] = useState(false)
  const [minDate, setMinDate] = useState('')
  const [done, setDone] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [files, setFiles] = useState<File[]>([])

  const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']

  function addFiles(list: FileList | null) {
    if (!list) return
    const next = [...files]
    for (const f of Array.from(list)) {
      if (!ALLOWED.includes(f.type)) { setErr(t('ev.15')); continue }
      if (f.size > 5 * 1024 * 1024) { setErr(t('ev.16')); continue }
      if (next.length >= 4) { setErr(t('ev.17')); break }
      next.push(f)
    }
    setFiles(next)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const ts = new Date(startsAt).getTime()
    if (!startsAt || Number.isNaN(ts) || ts < Date.now()) { setErr(t('ev.18')); return }
    setBusy(true); setErr(null)
    const supabase = createClient()
    const uploaded: string[] = []
    const urls: string[] = []
    for (const f of files) {
      const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${userId}/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('event-images').upload(path, f, { contentType: f.type })
      if (upErr) {
        if (uploaded.length) await supabase.storage.from('event-images').remove(uploaded)
        setBusy(false); setErr(t('ev.19') + dbMsg(upErr.message, t)); return
      }
      uploaded.push(path)
      urls.push(supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl)
    }
    const { error } = await supabase.from('events').insert({
      title: title.trim(),
      description: description.trim() || null,
      location: location.trim() || null,
      starts_at: new Date(startsAt).toISOString(),
      emoji,
      kind,
      capacity: capacity ? Math.max(1, Math.min(5000, Math.round(Number(capacity)))) : null,
      created_by: userId,
      community_id: communityId || null,
      images: urls,
    })
    setBusy(false)
    if (error) {
      if (uploaded.length) await supabase.storage.from('event-images').remove(uploaded)
      setErr(dbMsg(error.message, t)); return
    }
    setTitle(''); setDescription(''); setLocation(''); setStartsAt(''); setFiles([]); setKind('other'); setCapacity(''); setOpen(false)
    setDone(true)
    setTimeout(() => setDone(false), 4000)
    router.refresh()
  }

  // сравнение строк ГГГГ-ММ-ДДTчч:мм; minDate — момент открытия формы
  const past = !!startsAt && !!minDate && startsAt < minDate
  const input = 'w-full rounded-md border px-3 py-2 text-sm bg-transparent'
  const bs = { borderColor: 'var(--color-border)' }
  if (!open) {
    return (
      <div className="space-y-2">
        {done && <p className="text-sm text-green-700 bg-green-50 rounded-md px-3 py-2">{t('ev.20')}</p>}
      <button type="button" onClick={() => { setDone(false); setMinDate(localNow()); setOpen(true) }} className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium"
        style={{ background: 'var(--color-primary)', color: '#fff' }}>
        <Plus size={16} /> {t('ev.21')}
      </button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="rounded-xl border p-4 space-y-3" style={{ ...bs, background: 'var(--color-surface)' }}>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('ev2.kind')}</p>
        <div className="flex flex-wrap gap-1.5">
          {EVENT_KINDS.map((k) => (
            <button key={k} type="button" className="ev-kind-chip" data-on={kind === k} style={{ ['--k' as string]: KIND[k].color }}
              onClick={() => { setKind(k); setEmoji(KIND[k].emoji) }}>{KIND[k].emoji} {t(KIND[k].label)}</button>
          ))}
        </div>
      </div>
      <div className="flex gap-1 flex-wrap">
        {EMOJIS.map((em) => (
          <button key={em} type="button" onClick={() => setEmoji(em)} className="w-9 h-9 rounded-md text-xl"
            style={{ border: emoji === em ? '2px solid var(--color-primary)' : '1px solid var(--color-border)' }}>{em}</button>
        ))}
      </div>
      {!fixedCommunityId && communities.length > 0 && (
        <select className={input} style={bs} value={communityId} onChange={(e) => setCommunityId(e.target.value)} required={!canPersonal}>
          {canPersonal && <option value="">{t('ev.22')}</option>}
          {communities.map((c) => <option key={c.id} value={c.id}>{t('ev.23', { emoji: c.emoji, name: c.name })}</option>)}
        </select>
      )}
      <input className={input} style={bs} required minLength={3} maxLength={120} placeholder={t('ev.24')} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={input} style={bs} maxLength={2000} rows={3} placeholder={t('msg.49')} value={description} onChange={(e) => setDescription(e.target.value)} />
      <input className={input} style={bs} maxLength={120} placeholder={t('ev.25')} value={location} onChange={(e) => setLocation(e.target.value)} />
      <input className={input} style={past ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220,38,38,.2)' } : bs} type="datetime-local" required min={minDate} value={startsAt}
        aria-invalid={past} onChange={(e) => { setStartsAt(e.target.value); setErr(null) }} />
      {past && <p className="-mt-1 text-xs font-medium text-red-600">{t('ev.18')}</p>}
      <label className="flex items-center gap-2 text-sm">
        <span className="shrink-0 text-gray-600">{t('ev2.capacity')}</span>
        <input type="number" min={1} max={5000} inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder={t('ev2.capacity_ph')}
          className={input} style={bs} />
      </label>
      <div className="space-y-2">
        {files.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {files.map((f, i) => (
              <div key={i} className="relative w-16 h-16 rounded-md overflow-hidden border" style={bs}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={URL.createObjectURL(f)} alt="" className="w-full h-full object-cover" />
                <button type="button" aria-label={t('ev.26')} onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center"><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {files.length < 4 && (
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer px-3 py-2 rounded-md border" style={bs}>
            <ImagePlus size={16} /> {t('ev.27', { length: files.length })}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden"
              onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </label>
        )}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy || past} className="px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50" style={{ background: 'var(--color-primary)', color: '#fff' }}>{busy ? t('ev.28') : t('ev.29')}</button>
        <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-md text-sm border" style={bs}>{t('msg.53')}</button>
      </div>
    </form>
  )
}
