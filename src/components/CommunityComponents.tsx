'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

const bs = { borderColor: 'var(--color-border)' }
const input = 'w-full rounded-md border px-3 py-2 text-sm bg-transparent'
const EMOJIS = ['🎓', '💻', '⚖️', '📊', '🏦', '📣', '⚽', '🎭', '🎤', '🏆']
export const COLORS = ['#C8323B', '#7C3AED', '#0EA5E9', '#16A34A', '#F59E0B', '#111827']

export function FollowButton({ communityId, userId, initialFollowing, initialCount }: { communityId: string; userId: string; initialFollowing: boolean; initialCount: number }) {
  const { t } = useI18n()
  const [following, setFollowing] = useState(initialFollowing)
  const [count, setCount] = useState(initialCount)

  async function toggle() {
    const supabase = createClient()
    const next = !following
    setFollowing(next); setCount((n) => n + (next ? 1 : -1))
    const q = next
      ? supabase.from('community_follows').insert({ community_id: communityId, user_id: userId })
      : supabase.from('community_follows').delete().eq('community_id', communityId).eq('user_id', userId)
    const { error } = await q
    if (error) { setFollowing(!next); setCount((n) => n + (next ? -1 : 1)) }
  }
  return (
    <button type="button" onClick={toggle} className="px-4 py-1.5 rounded-full text-sm font-medium border"
      style={following ? bs : { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }}>
      {following ? t('msg.97') : t('msg.98')} · {count}
    </button>
  )
}

export function CommunityCreateForm({ userId }: { userId: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [emoji, setEmoji] = useState('🎓')
  const [color, setColor] = useState(COLORS[0])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    const { data, error } = await createClient().from('communities')
      .insert({ name: name.trim(), description: description.trim() || null, emoji, color, created_by: userId })
      .select('id').single()
    setBusy(false)
    if (error || !data) { setErr(dbMsg(error?.message, t) || t('msg.99')); return }
    router.push(`/events?tab=communities&c=${data.id}`)
    router.refresh()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium"
        style={{ background: 'var(--color-primary)', color: '#fff' }}><Plus size={16} /> {t('msg.100')}</button>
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
      <div className="flex gap-2">
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className="w-7 h-7 rounded-full"
            style={{ background: c, outline: color === c ? '2px solid var(--color-ink)' : 'none', outlineOffset: 2 }} />
        ))}
      </div>
      <input className={input} style={bs} required minLength={2} maxLength={80} placeholder={t('msg.101')} value={name} onChange={(e) => setName(e.target.value)} />
      <textarea className={input} style={bs} maxLength={500} rows={2} placeholder={t('msg.49')} value={description} onChange={(e) => setDescription(e.target.value)} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="px-4 py-2 rounded-md text-sm font-medium" style={{ background: 'var(--color-primary)', color: '#fff' }}>{busy ? t('msg.102') : t('msg.7')}</button>
        <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-md text-sm border" style={bs}>{t('msg.53')}</button>
      </div>
    </form>
  )
}

type Person = { id: string; full_name: string | null; email: string | null }

export function EditorsManager({ communityId, editors }: { communityId: string; editors: Person[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Person[]>([])
  const [err, setErr] = useState<string | null>(null)

  async function search(v: string) {
    setQ(v)
    if (v.trim().length < 1) { setFound([]); return }
    const { data } = await createClient().from('profiles').select('id, full_name, email').ilike('full_name', `%${v.trim()}%`).limit(6)
    setFound((data as Person[]) || [])
  }
  async function add(p: Person) {
    setErr(null)
    const { error } = await createClient().from('community_editors').insert({ community_id: communityId, user_id: p.id })
    if (error) { setErr(dbMsg(error.message, t)); return }
    setQ(''); setFound([]); router.refresh()
  }
  async function remove(id: string) {
    await createClient().from('community_editors').delete().eq('community_id', communityId).eq('user_id', id)
    router.refresh()
  }

  return (
    <div className="rounded-xl border p-4 space-y-3" style={{ ...bs, background: 'var(--color-surface)' }}>
      <h3 className="font-medium text-sm">{t('msg.103')}</h3>
      <div className="flex gap-2 flex-wrap">
        {editors.length === 0 && <span className="text-xs text-gray-400">{t('msg.104')}</span>}
        {editors.map((p) => (
          <span key={p.id} className="flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full text-sm border" style={bs}>
            {p.full_name || p.email}
            <button type="button" aria-label={t('msg.105')} onClick={() => remove(p.id)}><X size={14} /></button>
          </span>
        ))}
      </div>
      <input className={input} style={bs} placeholder={t('msg.106')} value={q} onChange={(e) => search(e.target.value)} />
      {found.map((p) => (
        <button key={p.id} type="button" onClick={() => add(p)} className="w-full text-left px-3 py-2 text-sm rounded-md hover:bg-black/5">
          + {p.full_name || p.email}
        </button>
      ))}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  )
}
