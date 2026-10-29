'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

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
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [emoji, setEmoji] = useState('🎉')
  const [communityId, setCommunityId] = useState<string>(fixedCommunityId ?? (canPersonal ? '' : communities[0]?.id ?? ''))
  const [busy, setBusy] = useState(false)
  const [minDate, setMinDate] = useState('')
  const [done, setDone] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (new Date(startsAt).getTime() < Date.now()) { setErr('Дата и время должны быть в будущем'); return }
    setBusy(true); setErr(null)
    const { error } = await createClient().from('events').insert({
      title: title.trim(),
      description: description.trim() || null,
      location: location.trim() || null,
      starts_at: new Date(startsAt).toISOString(),
      emoji,
      created_by: userId,
      community_id: communityId || null,
    })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setTitle(''); setDescription(''); setLocation(''); setStartsAt(''); setOpen(false)
    setDone(true)
    setTimeout(() => setDone(false), 4000)
    router.refresh()
  }

  const input = 'w-full rounded-md border px-3 py-2 text-sm bg-transparent'
  const bs = { borderColor: 'var(--color-border)' }
  if (!open) {
    return (
      <div className="space-y-2">
        {done && <p className="text-sm text-green-700 bg-green-50 rounded-md px-3 py-2">Опубликовано ✓ Пост появился в ленте.</p>}
      <button type="button" onClick={() => { setDone(false); setMinDate(localNow()); setOpen(true) }} className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium"
        style={{ background: 'var(--color-primary)', color: '#fff' }}>
        <Plus size={16} /> Новое мероприятие
      </button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="rounded-xl border p-4 space-y-3" style={{ ...bs, background: 'var(--color-surface)' }}>
      <div className="flex gap-1 flex-wrap">
        {EMOJIS.map((em) => (
          <button key={em} type="button" onClick={() => setEmoji(em)} className="w-9 h-9 rounded-md text-xl"
            style={{ border: emoji === em ? '2px solid var(--color-primary)' : '1px solid var(--color-border)' }}>{em}</button>
        ))}
      </div>
      {!fixedCommunityId && communities.length > 0 && (
        <select className={input} style={bs} value={communityId} onChange={(e) => setCommunityId(e.target.value)} required={!canPersonal}>
          {canPersonal && <option value="">От своего имени</option>}
          {communities.map((c) => <option key={c.id} value={c.id}>От имени: {c.emoji} {c.name}</option>)}
        </select>
      )}
      <input className={input} style={bs} required minLength={3} maxLength={120} placeholder="Название" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={input} style={bs} maxLength={2000} rows={3} placeholder="Описание" value={description} onChange={(e) => setDescription(e.target.value)} />
      <input className={input} style={bs} maxLength={120} placeholder="Место" value={location} onChange={(e) => setLocation(e.target.value)} />
      <input className={input} style={bs} type="datetime-local" required min={minDate} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="px-4 py-2 rounded-md text-sm font-medium" style={{ background: 'var(--color-primary)', color: '#fff' }}>{busy ? 'Сохраняем...' : 'Опубликовать'}</button>
        <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-md text-sm border" style={bs}>Отмена</button>
      </div>
    </form>
  )
}
