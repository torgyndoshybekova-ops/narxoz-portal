'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Megaphone, Send, Undo2, Trash2, Pencil, Eye, Clock, CheckCircle2, AlertCircle, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'

export type Announcement = {
  id: string; author_id: string; title: string; body: string; emoji: string
  audience: Audience; status: 'pending' | 'published' | 'rejected'; review_note: string | null
  created_at: string; published_at: string | null; author: string | null
}
type Audience = 'all' | 'students' | 'parents' | 'teachers' | 'staff'
const AUDIENCES: Audience[] = ['all', 'students', 'parents', 'teachers', 'staff']
const EMOJIS = ['📣', '🎉', '📅', '⚠️', '🏆', '🎓', '📚', '⚽', '🎭', '💡']

type Draft = { title: string; body: string; emoji: string; audience: Audience }
const field = 'w-full rounded-md border px-3 py-2 text-sm'
const fieldStyle = { borderColor: 'var(--color-border)', background: 'var(--color-bg)' }

function fmt(ts: string, lang: string) {
  return new Date(ts).toLocaleString(lang === 'kk' ? 'kk-KZ' : lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' })
}

// Анонсы: предлагают сотрудники и редакторы сообществ, SMM смотрит предпросмотр, правит и отправляет.
export default function AnnouncementsBoard({ published, mine, queue, userId, canPropose, isSmm }: {
  published: Announcement[]; mine: Announcement[]; queue: Announcement[]; userId: string; canPropose: boolean; isSmm: boolean
}) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [draft, setDraft] = useState<Draft>({ title: '', body: '', emoji: '📣', audience: 'all' })
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const supabase = createClient()

  const audLabel = (a: Audience) => t(`ann.aud_${a}` as 'ann.aud_all')

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true)
    const { error } = await fn()
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t)), false
    notify(ok)
    router.refresh()
    return true
  }

  async function propose() {
    if (draft.title.trim().length < 3 || !draft.body.trim()) return notifyError(t('ann.need_text'))
    const ok = await run(
      () => supabase.from('announcements').insert({ author_id: userId, title: draft.title.trim(), body: draft.body.trim(), emoji: draft.emoji, audience: draft.audience }),
      isSmm ? t('ann.saved_smm') : t('ann.sent_review'),
    )
    if (ok) setDraft({ title: '', body: '', emoji: '📣', audience: 'all' })
  }

  const preview = (a: Pick<Announcement, 'title' | 'body' | 'emoji' | 'audience'> & { author?: string | null; when?: string | null }) => (
    <div className="ann-card">
      <div className="flex items-start gap-3">
        <span className="ann-emoji">{a.emoji}</span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-bold leading-snug">{a.title || t('ann.title_ph')}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1"><Users size={12} /> {audLabel(a.audience)}</span>
            {a.author && <span>· {a.author}</span>}
            {a.when && <span>· {fmt(a.when, lang)}</span>}
          </p>
        </div>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm">{a.body || t('ann.body_ph')}</p>
    </div>
  )

  const editor = (d: Draft, set: (d: Draft) => void) => (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => set({ ...d, emoji: e })} className="h-8 w-8 rounded-md text-lg" style={{ background: d.emoji === e ? 'var(--tint-red)' : 'transparent', outline: d.emoji === e ? '1.5px solid var(--color-primary)' : 'none' }}>{e}</button>
        ))}
      </div>
      <input value={d.title} maxLength={120} onChange={(e) => set({ ...d, title: e.target.value })} placeholder={t('ann.title_ph')} className={field} style={fieldStyle} />
      <textarea value={d.body} maxLength={2000} rows={4} onChange={(e) => set({ ...d, body: e.target.value })} placeholder={t('ann.body_ph')} className={field} style={fieldStyle} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-gray-500">{t('ann.to')}</span>
        <select value={d.audience} onChange={(e) => set({ ...d, audience: e.target.value as Audience })} className="rounded-md border px-2 py-1.5 text-sm" style={fieldStyle}>
          {AUDIENCES.map((a) => <option key={a} value={a}>{audLabel(a)}</option>)}
        </select>
        <span className="ml-auto text-xs text-gray-400">{d.body.length}/2000</span>
      </div>
    </div>
  )

  return (
    <div className="space-y-5">
      {/* очередь SMM */}
      {isSmm && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Clock size={15} style={{ color: '#B45309' }} /> {t('ann.queue')}
            <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: queue.length ? 'var(--tint-amber)' : 'var(--tint-neutral)', color: queue.length ? '#B45309' : undefined }}>{queue.length}</span>
          </h2>
          {queue.length === 0 && <p className="rounded-xl border p-4 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>{t('ann.queue_empty')}</p>}
          {queue.map((a) => <ReviewCard key={a.id} a={a} busy={busy} setBusy={setBusy} editor={editor} preview={preview} audLabel={audLabel} />)}
        </section>
      )}

      {/* предложить анонс */}
      {canPropose && (
        <section className="rounded-2xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
          <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><Megaphone size={15} style={{ color: 'var(--color-primary)' }} /> {isSmm ? t('ann.new_smm') : t('ann.new')}</h2>
          <p className="mb-3 text-xs text-gray-500">{isSmm ? t('ann.new_smm_hint') : t('ann.new_hint')}</p>
          {editor(draft, setDraft)}
          {(draft.title || draft.body) && (
            <div className="mt-3">
              <p className="mb-1 flex items-center gap-1 text-xs font-medium text-gray-500"><Eye size={12} /> {t('ann.preview')}</p>
              {preview(draft)}
            </div>
          )}
          <button type="button" disabled={busy} onClick={propose} className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>
            <Send size={14} /> {isSmm ? t('ann.to_queue') : t('ann.submit')}
          </button>
        </section>
      )}

      {/* мои предложения */}
      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">{t('ann.mine')}</h2>
          {mine.map((a) => (
            <div key={a.id} id={`ann-${a.id}`} className="scroll-mt-20 rounded-xl border p-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              {editing === a.id ? (
                <EditOwn a={a} busy={busy} editor={editor} onDone={() => setEditing(null)} run={run} />
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{a.emoji}</span>
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{a.title}</p>
                    <StatusChip s={a.status} t={t} />
                  </div>
                  {a.status === 'rejected' && a.review_note && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-md px-2.5 py-2 text-xs" style={{ background: 'var(--tint-amber)', color: '#92400E' }}><AlertCircle size={13} className="mt-px shrink-0" /> {a.review_note}</p>
                  )}
                  {a.status !== 'published' && (
                    <div className="mt-2 flex gap-1.5">
                      <button type="button" onClick={() => setEditing(a.id)} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}><Pencil size={12} /> {a.status === 'rejected' ? t('ann.fix') : t('ann.edit')}</button>
                      <button type="button" disabled={busy} onClick={() => run(() => supabase.from('announcements').delete().eq('id', a.id), t('ann.deleted'))} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs text-red-600" style={{ borderColor: 'var(--color-border)' }}><Trash2 size={12} /> {t('ann.delete')}</button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </section>
      )}

      {/* отправленные анонсы */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t('ann.feed')}</h2>
        {published.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{t('ann.feed_empty')}</p>}
        {published.map((a) => (
          <div key={a.id} id={`ann-${a.id}`} className="scroll-mt-20">
            {preview({ ...a, when: a.published_at })}
            {isSmm && (
              <button type="button" disabled={busy} onClick={() => { if (confirm(t('ann.delete_q'))) void run(() => supabase.from('announcements').delete().eq('id', a.id), t('ann.deleted')) }} className="mt-1 inline-flex items-center gap-1 px-1 text-xs text-gray-400 hover:text-red-600">
                <Trash2 size={12} /> {t('ann.delete')}
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}

function StatusChip({ s, t }: { s: Announcement['status']; t: ReturnType<typeof useI18n>['t'] }) {
  const st = s === 'published' ? { bg: 'var(--tint-green)', fg: '#15803D', icon: <CheckCircle2 size={12} /> } : s === 'rejected' ? { bg: 'var(--tint-amber)', fg: '#B45309', icon: <Undo2 size={12} /> } : { bg: 'var(--tint-blue)', fg: '#1D4ED8', icon: <Clock size={12} /> }
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: st.bg, color: st.fg }}>{st.icon} {t(`ann.st_${s}` as 'ann.st_pending')}</span>
}

type Run = (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => Promise<boolean>

function EditOwn({ a, busy, editor, onDone, run }: { a: Announcement; busy: boolean; editor: (d: Draft, set: (d: Draft) => void) => React.ReactNode; onDone: () => void; run: Run }) {
  const { t } = useI18n()
  const [d, setD] = useState<Draft>({ title: a.title, body: a.body, emoji: a.emoji, audience: a.audience })
  async function save() {
    const ok = await run(() => createClient().from('announcements').update({ title: d.title.trim(), body: d.body.trim(), emoji: d.emoji, audience: d.audience }).eq('id', a.id), t('ann.sent_review'))
    if (ok) onDone()
  }
  return (
    <div className="space-y-2">
      {editor(d, setD)}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}><Send size={13} /> {t('ann.resubmit')}</button>
        <button type="button" onClick={onDone} className="rounded-md border px-3 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('ann.cancel')}</button>
      </div>
    </div>
  )
}

// карточка в очереди SMM: правка → живой предпросмотр → отправить или вернуть с причиной
function ReviewCard({ a, busy, setBusy, editor, preview, audLabel }: {
  a: Announcement; busy: boolean; setBusy: (b: boolean) => void
  editor: (d: Draft, set: (d: Draft) => void) => React.ReactNode
  preview: (a: Pick<Announcement, 'title' | 'body' | 'emoji' | 'audience'> & { author?: string | null }) => React.ReactNode
  audLabel: (a: Audience) => string
}) {
  const { t, tp } = useI18n()
  const router = useRouter()
  const [d, setD] = useState<Draft>({ title: a.title, body: a.body, emoji: a.emoji, audience: a.audience })
  const [edit, setEdit] = useState(false)
  const [note, setNote] = useState('')
  const [rejecting, setRejecting] = useState(false)

  async function review(action: 'publish' | 'reject') {
    if (action === 'publish' && !confirm(t('ann.publish_q', { aud: audLabel(d.audience) }))) return
    setBusy(true)
    const { data, error } = await createClient().rpc('announcement_review', {
      p_id: a.id, p_action: action, p_title: d.title, p_body: d.body, p_audience: d.audience, p_emoji: d.emoji, p_note: action === 'reject' ? note : null,
    })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    notify(action === 'publish' ? t('ann.published_n', { n: Number(data) || 0, u: tp('unit.person', Number(data) || 0) }) : t('ann.rejected'))
    router.refresh()
  }

  return (
    <div id={`ann-${a.id}`} className="scroll-mt-20 rounded-2xl border p-4" style={{ borderColor: '#F59E0B', background: 'var(--color-surface)' }}>
      <p className="mb-2 text-xs text-gray-500">{t('ann.from', { name: a.author || '—' })}</p>
      {edit ? editor(d, setD) : null}
      <p className="mb-1 mt-2 flex items-center gap-1 text-xs font-medium text-gray-500"><Eye size={12} /> {t('ann.preview_as')}</p>
      {preview({ ...d, author: a.author })}
      {rejecting && (
        <textarea value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} placeholder={t('ann.note_ph')} className={`${field} mt-2`} style={fieldStyle} />
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" disabled={busy} onClick={() => review('publish')} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 text-sm font-medium text-white disabled:opacity-60" style={{ background: '#16803D' }}><Send size={14} /> {t('ann.publish')}</button>
        <button type="button" onClick={() => setEdit((v) => !v)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-sm" style={{ borderColor: 'var(--color-border)' }}><Pencil size={13} /> {edit ? t('ann.edit_done') : t('ann.edit')}</button>
        {rejecting ? (
          <button type="button" disabled={busy || !note.trim()} onClick={() => review('reject')} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-sm disabled:opacity-50" style={{ borderColor: '#F59E0B', color: '#B45309' }}><Undo2 size={13} /> {t('ann.return')}</button>
        ) : (
          <button type="button" onClick={() => setRejecting(true)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-sm" style={{ borderColor: 'var(--color-border)' }}><Undo2 size={13} /> {t('ann.return_btn')}</button>
        )}
      </div>
    </div>
  )
}
