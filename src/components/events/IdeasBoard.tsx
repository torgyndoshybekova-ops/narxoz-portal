'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lightbulb, ThumbsUp, Check, X, Trash2, PartyPopper, MessageSquareReply } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'
import { EVENT_KINDS, KIND, kindOf } from '@/lib/eventKinds'

export type Idea = {
  id: string; author_id: string; title: string; description: string | null; kind: string
  status: 'new' | 'approved' | 'rejected' | 'done'; reply: string | null; created_at: string
  author: string | null; votes: number; voted: boolean
}
const STATUS_STYLE: Record<Idea['status'], { bg: string; fg: string }> = {
  new: { bg: 'var(--tint-amber)', fg: '#b45309' }, approved: { bg: 'var(--tint-green)', fg: '#15803d' },
  rejected: { bg: 'var(--tint-neutral)', fg: '#78716c' }, done: { bg: 'var(--tint-blue)', fg: '#1d4ed8' },
}

// Идеи мероприятий: студенты предлагают и голосуют, воспитательная работа одобряет.
export default function IdeasBoard({ ideas, userId, canModerate }: { ideas: Idea[]; userId: string; canModerate: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [kind, setKind] = useState<string>('other')
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState(ideas)
  const [replyFor, setReplyFor] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [sort, setSort] = useState<'top' | 'new'>('top')

  async function propose(e: React.FormEvent) {
    e.preventDefault()
    if (title.trim().length < 3) return notifyError(t('ev2.idea_short'))
    setBusy(true)
    const { error } = await createClient().from('event_ideas').insert({ author_id: userId, title: title.trim(), description: desc.trim() || null, kind })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setTitle(''); setDesc(''); setKind('other')
    notify('fb.idea_sent')
    router.refresh()
  }

  async function vote(i: Idea) {
    const supabase = createClient()
    const next = !i.voted
    setList((xs) => xs.map((x) => (x.id === i.id ? { ...x, voted: next, votes: x.votes + (next ? 1 : -1) } : x)))
    const { error } = next
      ? await supabase.from('event_idea_votes').insert({ idea_id: i.id, user_id: userId })
      : await supabase.from('event_idea_votes').delete().eq('idea_id', i.id).eq('user_id', userId)
    if (error) {
      setList((xs) => xs.map((x) => (x.id === i.id ? { ...x, voted: !next, votes: x.votes + (next ? -1 : 1) } : x)))
      notifyError(dbMsg(error.message, t))
    }
  }

  async function setStatus(i: Idea, status: Idea['status'], text?: string) {
    const { data, error } = await createClient().from('event_ideas').update({ status, reply: text?.trim() || i.reply }).eq('id', i.id).select('id')
    if (error || !data?.length) return notifyError(error ? dbMsg(error.message, t) : t('dberr.no_rights'))
    setList((xs) => xs.map((x) => (x.id === i.id ? { ...x, status, reply: text?.trim() || x.reply } : x)))
    setReplyFor(null); setReply('')
    notify(status === 'approved' ? 'fb.idea_approved' : status === 'done' ? 'fb.idea_done' : 'fb.idea_rejected')
  }

  async function remove(i: Idea) {
    const { data, error } = await createClient().from('event_ideas').delete().eq('id', i.id).select('id')
    if (error || !data?.length) return notifyError(error ? dbMsg(error.message, t) : t('dberr.no_rights'))
    setList((xs) => xs.filter((x) => x.id !== i.id))
  }

  const shown = [...list].sort((a, b) => (sort === 'top' ? b.votes - a.votes || b.created_at.localeCompare(a.created_at) : b.created_at.localeCompare(a.created_at)))
    .sort((a, b) => Number(a.status === 'rejected') - Number(b.status === 'rejected'))

  return (
    <div className="space-y-4">
      <form onSubmit={propose} className="ev-in space-y-2.5 rounded-2xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        <p className="flex items-center gap-2 font-semibold"><Lightbulb size={18} className="text-amber-500" /> {t('ev2.idea_title')}</p>
        <p className="text-xs text-gray-500">{t('ev2.idea_hint')}</p>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={t('ev2.idea_ph')}
          className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={1000} rows={2} placeholder={t('ev2.idea_desc_ph')}
          className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
        <div className="flex flex-wrap gap-1.5">
          {EVENT_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className="ev-kind-chip" data-on={kind === k}
              style={{ ['--k' as string]: KIND[k].color }}>{KIND[k].emoji} {t(KIND[k].label)}</button>
          ))}
        </div>
        <button disabled={busy} className="rounded-full px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('ev2.idea_send')}</button>
      </form>

      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-500">{t('ev2.ideas_n', { n: list.length })}</p>
        <div className="flex rounded-full border p-0.5 text-xs" style={{ borderColor: 'var(--color-border)' }}>
          {(['top', 'new'] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} className="rounded-full px-3 py-1 font-medium" style={sort === s ? { background: 'var(--color-primary)', color: '#fff' } : undefined}>
              {s === 'top' ? t('ev2.sort_top') : t('ev2.sort_new')}
            </button>
          ))}
        </div>
      </div>

      {shown.map((i, n) => {
        const k = KIND[kindOf(i.kind)]
        const st = STATUS_STYLE[i.status]
        const mine = i.author_id === userId
        return (
          <article key={i.id} className="ev-in flex gap-3 rounded-2xl border p-3.5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', opacity: i.status === 'rejected' ? 0.65 : 1, ['--i' as string]: Math.min(n, 10) }}>
            <button type="button" onClick={() => vote(i)} disabled={i.status === 'rejected' || i.status === 'done'} aria-pressed={i.voted}
              className={`ev-vote ${i.voted ? 'is-on' : ''}`}>
              <ThumbsUp size={18} fill={i.voted ? 'currentColor' : 'none'} />
              <span className="text-sm font-bold">{i.votes}</span>
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: k.color }}>{k.emoji} {t(k.label)}</span>
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: st.bg, color: st.fg }}>{t(`ev2.st_${i.status}` as Parameters<typeof t>[0])}</span>
              </div>
              <h3 className="mt-1 font-semibold leading-snug">{i.title}</h3>
              {i.description && <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-600">{i.description}</p>}
              <p className="mt-1 text-xs text-gray-400">{i.author || '—'}</p>
              {i.reply && <p className="mt-2 rounded-lg px-2.5 py-1.5 text-sm" style={{ background: 'var(--color-bg)' }}><MessageSquareReply size={13} className="mr-1 inline" />{i.reply}</p>}

              {(canModerate || (mine && i.status === 'new')) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {canModerate && i.status !== 'approved' && i.status !== 'done' && (
                    <button onClick={() => setReplyFor(replyFor === i.id ? null : i.id)} className="ev-mini is-ok"><Check size={13} /> {t('ev2.approve')}</button>
                  )}
                  {canModerate && i.status === 'approved' && <button onClick={() => setStatus(i, 'done')} className="ev-mini is-info"><PartyPopper size={13} /> {t('ev2.mark_done')}</button>}
                  {canModerate && i.status === 'new' && <button onClick={() => setReplyFor(replyFor === `r${i.id}` ? null : `r${i.id}`)} className="ev-mini"><X size={13} /> {t('ev2.reject')}</button>}
                  <button onClick={() => remove(i)} className="ev-mini" aria-label={t('cw.delete')}><Trash2 size={13} /></button>
                </div>
              )}
              {(replyFor === i.id || replyFor === `r${i.id}`) && (
                <div className="mt-2 flex gap-1.5">
                  <input value={reply} onChange={(e) => setReply(e.target.value)} maxLength={500} placeholder={t('ev2.reply_ph')}
                    className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
                  <button onClick={() => setStatus(i, replyFor === i.id ? 'approved' : 'rejected', reply)} className="rounded-lg px-3 text-sm font-semibold text-white" style={{ background: replyFor === i.id ? '#16a34a' : '#78716c' }}>OK</button>
                </div>
              )}
            </div>
          </article>
        )
      })}
      {list.length === 0 && <p className="py-8 text-center text-sm text-gray-400">{t('ev2.ideas_empty')}</p>}
    </div>
  )
}
