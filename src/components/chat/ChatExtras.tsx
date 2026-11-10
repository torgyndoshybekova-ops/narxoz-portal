'use client'

// Возможности чата как в WhatsApp — общие для личных и групповых чатов:
// закреплённые сообщения (до 3), избранное, пересылка, «Данные» сообщения, выбор нескольких.
// Права проверяет база (миграция 20261109000003_chat_extras): здесь только интерфейс.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pin, X, Star, Forward, Copy, Trash2, Check, CheckCheck, Search, Users, User, Loader2 } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import { fmtHM, fmtDayMonth } from '@/lib/i18n/units'
import { useIsClient } from '@/lib/useIsClient'

export type Convo = { kind: 'dm'; me: string; contactId: string } | { kind: 'channel'; me: string; channelId: string }
export type FwdMsg = { content: string; file_url?: string | null; file_type?: string | null; file_name?: string | null }
type Target = { kind: 'dm' | 'channel'; id: string; name: string }
type PinRow = { id: number; msgId: string; text: string; at: string }
type StarRow = { msgId: string; text: string; at: string }

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
export const dmPair = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`)
const short = (s: string) => (s.length > 90 ? s.slice(0, 90) + '…' : s)

// прокрутить к сообщению и коротко подсветить его
export function jumpToMessage(msgId: string) {
  const el = document.getElementById(`msg-${msgId}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.classList.remove('msg-flash')
  void el.offsetWidth
  el.classList.add('msg-flash')
  setTimeout(() => el.classList.remove('msg-flash'), 1600)
}

// ---------- состояние: закрепы и избранное текущего чата ----------
export function useChatExtras(supabase: SupabaseClient, convo: Convo) {
  const { t } = useI18n()
  const [pins, setPins] = useState<PinRow[]>([])
  const [stars, setStars] = useState<StarRow[]>([])
  const isDm = convo.kind === 'dm'
  const key = isDm ? dmPair(convo.me, convo.contactId) : convo.channelId
  const col = isDm ? 'dm_id' : 'msg_id'
  const ref = (id: string): { dm_id?: string; msg_id?: string } => (isDm ? { dm_id: id } : { msg_id: id })

  const loadPins = useCallback(async () => {
    const q = supabase.from('message_pins').select('id, dm_id, msg_id, created_at, direct_messages(content), messages(content)').order('created_at', { ascending: false })
    const { data } = await (isDm ? q.eq('dm_pair', key) : q.eq('channel_id', key))
    setPins(
      (data || []).map((p) => ({
        id: p.id as number,
        msgId: (p.dm_id || p.msg_id) as string,
        text: (one(p.direct_messages as unknown as { content: string } | null)?.content ?? one(p.messages as unknown as { content: string } | null)?.content ?? '') as string,
        at: p.created_at as string,
      })),
    )
  }, [supabase, isDm, key])

  const loadStars = useCallback(async () => {
    if (isDm) {
      const { data } = await supabase.from('message_stars').select('dm_id, created_at, direct_messages!inner(content, created_at, sender_id, recipient_id)').not('dm_id', 'is', null)
      const other = convo.contactId
      setStars(
        (data || [])
          .map((s) => ({ s, m: one(s.direct_messages as unknown as { content: string; created_at: string; sender_id: string; recipient_id: string } | null) }))
          .filter(({ m }) => m && (m.sender_id === other || m.recipient_id === other))
          .map(({ s, m }) => ({ msgId: s.dm_id as string, text: m!.content, at: m!.created_at })),
      )
    } else {
      const { data } = await supabase.from('message_stars').select('msg_id, messages!inner(content, created_at, channel_id)').eq('messages.channel_id', key)
      setStars(
        (data || []).map((s) => {
          const m = one(s.messages as unknown as { content: string; created_at: string } | null)
          return { msgId: s.msg_id as string, text: m?.content ?? '', at: m?.created_at ?? '' }
        }),
      )
    }
  }, [supabase, isDm, key, convo])

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void loadPins()
      void loadStars()
    })
    // закрепы меняются у собеседников сразу
    const ch = supabase
      .channel(`pins-${key}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_pins' }, () => void loadPins())
      .subscribe()
    return () => {
      cancelAnimationFrame(id)
      supabase.removeChannel(ch)
    }
  }, [supabase, key, loadPins, loadStars])

  const pinnedIds = useMemo(() => new Set(pins.map((p) => p.msgId)), [pins])
  const starredIds = useMemo(() => new Set(stars.map((s) => s.msgId)), [stars])

  async function togglePin(msgId: string) {
    const existing = pins.find((p) => p.msgId === msgId)
    const { error } = existing
      ? await supabase.from('message_pins').delete().eq('id', existing.id)
      : await supabase.from('message_pins').insert(ref(msgId))
    if (error) return notifyError(dbMsg(error.message, t))
    notify(t(existing ? 'chat.unpinned_ok' : 'chat.pinned_ok'))
    void loadPins()
  }

  async function unpin(pinId: number) {
    const { error } = await supabase.from('message_pins').delete().eq('id', pinId)
    if (error) return notifyError(dbMsg(error.message, t))
    void loadPins()
  }

  // одно сообщение или несколько: если все уже в избранном — убираем, иначе добавляем
  async function toggleStars(msgIds: string[]) {
    const ids = msgIds.filter((id) => !id.startsWith('temp-'))
    if (!ids.length) return
    const allStarred = ids.every((id) => starredIds.has(id))
    const { error } = allStarred
      ? await supabase.from('message_stars').delete().in(col, ids)
      : await supabase.from('message_stars').upsert(
          ids.filter((id) => !starredIds.has(id)).map(ref),
          { onConflict: isDm ? 'user_id,dm_id' : 'user_id,msg_id', ignoreDuplicates: true },
        )
    if (error) return notifyError(dbMsg(error.message, t))
    void loadStars()
  }

  return { pins, stars, pinnedIds, starredIds, togglePin, unpin, toggleStars, reloadStars: loadStars }
}

// ---------- пересылка ----------
// файл копируется в папку чата-получателя: доступ к вложениям проверяется по папке чата
async function copyFile(supabase: SupabaseClient, url: string, folder: string): Promise<string | null> {
  const m = url.match(/\/chat-attachments\/(.+?)(?:\?|$)/)
  if (!m) return null
  const from = decodeURIComponent(m[1])
  const ext = from.includes('.') ? from.slice(from.lastIndexOf('.')) : ''
  const to = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`
  const { error } = await supabase.storage.from('chat-attachments').copy(from, to)
  if (error) return null
  return supabase.storage.from('chat-attachments').getPublicUrl(to).data.publicUrl
}

export async function forwardMessages(supabase: SupabaseClient, me: string, msgs: FwdMsg[], targets: Target[], t: ReturnType<typeof useI18n>['t']) {
  let ok = 0
  for (const target of targets) {
    const folder = target.kind === 'dm' ? `dm-${[me, target.id].sort().join('-')}` : `group-${target.id}`
    for (const msg of msgs) {
      let file_url: string | null = null
      if (msg.file_url) {
        file_url = await copyFile(supabase, msg.file_url, folder)
        if (!file_url) notifyError(t('chat.fw_file_fail'))
      }
      if (!msg.content && !file_url) continue
      const base = { content: msg.content || '', file_url, file_type: file_url ? msg.file_type : null, file_name: file_url ? msg.file_name : null, forwarded: true }
      const { error } =
        target.kind === 'dm'
          ? await supabase.from('direct_messages').insert({ ...base, sender_id: me, recipient_id: target.id })
          : await supabase.from('messages').insert({ ...base, sender_id: me, channel_id: target.id })
      if (error) {
        notifyError(`${target.name}: ${dbMsg(error.message, t)}`)
        break
      }
      ok++
    }
  }
  if (ok) notify(t('chat.fw_done'))
  return ok
}

// ---------- общие стили панелей ----------
const panel = { background: 'var(--color-surface)', color: 'var(--color-ink)', border: '1px solid var(--color-border)' }

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const { t } = useI18n()
  const mounted = useIsClient()
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  if (!mounted) return null
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="cx-modal relative flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl shadow-2xl sm:rounded-2xl" style={panel}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--color-border)' }}>
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 opacity-70 hover:opacity-100" aria-label={t('common.close')}>
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer}
      </div>
    </div>,
    document.body,
  )
}

// ---------- полоска закреплённого сообщения ----------
export function PinnedBar({ pins, canUnpin, onUnpin, dark }: { pins: PinRow[]; canUnpin: boolean; onUnpin: (pinId: number) => void; dark?: boolean }) {
  const { t } = useI18n()
  const [idx, setIdx] = useState(0)
  if (!pins.length) return null
  const i = idx % pins.length
  const p = pins[i]
  return (
    <div
      className={`relative z-10 flex shrink-0 items-center gap-2 border-b px-4 py-2 text-sm ${dark ? 'border-white/10 bg-black/30 text-white backdrop-blur-md' : ''}`}
      style={dark ? undefined : { background: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-ink)' }}
    >
      {/* несколько закрепов — полоски слева, как в WhatsApp */}
      {pins.length > 1 && (
        <span className="flex h-8 flex-col justify-center gap-0.5" aria-hidden="true">
          {pins.map((x, k) => (
            <span key={x.id} className="w-0.5 flex-1 rounded-full" style={{ background: k === i ? 'var(--color-primary)' : 'rgba(127,127,127,.35)' }} />
          ))}
        </span>
      )}
      <Pin size={15} className="shrink-0 text-primary" />
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => {
          jumpToMessage(p.msgId)
          setIdx(i + 1) // следующее нажатие — к следующему закрепу
        }}
      >
        <span className="block text-[11px] font-semibold text-primary">
          {t('chat.pinned')}
          {pins.length > 1 ? ` ${i + 1}/${pins.length}` : ''}
        </span>
        <span className="block truncate text-xs opacity-80">{short(p.text) || '📎'}</span>
      </button>
      {canUnpin && (
        <button type="button" onClick={() => onUnpin(p.id)} className="shrink-0 rounded-full p-1 opacity-60 hover:opacity-100" aria-label={t('chat.unpin')} title={t('chat.unpin')}>
          <X size={15} />
        </button>
      )}
    </div>
  )
}

// ---------- верхняя панель режима выбора ----------
export function SelectBar({ count, canDelete, allStarred, onCopy, onStar, onForward, onDelete, onCancel, dark }: {
  count: number; canDelete: boolean; allStarred: boolean; onCopy: () => void; onStar: () => void; onForward: () => void; onDelete: () => void; onCancel: () => void; dark?: boolean
}) {
  const { t } = useI18n()
  const btn = 'rounded-full p-2 disabled:opacity-30 hover:bg-black/10'
  return (
    <div
      className={`relative z-20 flex shrink-0 items-center gap-1 border-b px-3 py-2 ${dark ? 'border-white/10 bg-black/40 text-white backdrop-blur-xl' : ''}`}
      style={dark ? undefined : { background: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-ink)' }}
    >
      <button type="button" onClick={onCancel} className={btn} aria-label={t('chat.cancel')}>
        <X size={18} />
      </button>
      <span className="flex-1 text-sm font-semibold">{t('chat.selected', { n: count })}</span>
      <button type="button" onClick={onStar} disabled={!count} className={btn} title={t(allStarred ? 'chat.unstar' : 'chat.star')} aria-label={t(allStarred ? 'chat.unstar' : 'chat.star')}>
        <Star size={18} fill={allStarred && count ? 'currentColor' : 'none'} />
      </button>
      <button type="button" onClick={onCopy} disabled={!count} className={btn} title={t('msg.89')} aria-label={t('msg.89')}>
        <Copy size={18} />
      </button>
      <button type="button" onClick={onForward} disabled={!count} className={btn} title={t('chat.forward')} aria-label={t('chat.forward')}>
        <Forward size={18} />
      </button>
      <button type="button" onClick={onDelete} disabled={!count || !canDelete} className={`${btn} text-red-500`} title={t('msg.27')} aria-label={t('msg.27')}>
        <Trash2 size={18} />
      </button>
    </div>
  )
}

// ---------- выбор, куда переслать ----------
export function ForwardDialog({ supabase, me, msgs, onClose }: { supabase: SupabaseClient; me: string; msgs: FwdMsg[]; onClose: () => void }) {
  const { t } = useI18n()
  const [list, setList] = useState<Target[] | null>(null)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Target[]>([])
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      // недавние собеседники + каналы, которые видны (база сама отфильтрует по правам)
      const [{ data: dms }, { data: chans }] = await Promise.all([
        supabase.from('direct_messages').select('sender_id, recipient_id, created_at').order('created_at', { ascending: false }).limit(300),
        supabase.from('channels').select('id, name').order('name'),
      ])
      const ids: string[] = []
      for (const d of dms || []) {
        const other = d.sender_id === me ? d.recipient_id : d.sender_id
        if (other && other !== me && !ids.includes(other)) ids.push(other)
      }
      const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids.slice(0, 40)) : { data: [] }
      const names = new Map((people || []).map((p) => [p.id as string, (p.full_name as string) || '—']))
      if (!alive) return
      setList([
        ...ids.slice(0, 40).filter((id) => names.has(id)).map((id) => ({ kind: 'dm' as const, id, name: names.get(id)! })),
        ...(chans || []).map((c) => ({ kind: 'channel' as const, id: c.id as string, name: c.name as string })),
      ])
    })()
    return () => {
      alive = false
    }
  }, [supabase, me])

  const shown = (list || []).filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()))
  const isPicked = (x: Target) => picked.some((p) => p.kind === x.kind && p.id === x.id)
  const toggle = (x: Target) => setPicked((p) => (isPicked(x) ? p.filter((y) => !(y.kind === x.kind && y.id === x.id)) : p.length >= 5 ? p : [...p, x]))

  async function send() {
    setSending(true)
    await forwardMessages(supabase, me, msgs, picked, t)
    setSending(false)
    onClose()
  }

  const row = (x: Target) => (
    <button key={`${x.kind}-${x.id}`} type="button" onClick={() => toggle(x)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-black/5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--color-bg)' }}>
        {x.kind === 'dm' ? <User size={16} /> : <Users size={16} />}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{x.name}</span>
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
        style={isPicked(x) ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border)' }}
      >
        {isPicked(x) && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  )

  return (
    <Modal
      title={t('chat.fw_title')}
      onClose={onClose}
      footer={
        <div className="border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
          <button
            type="button"
            onClick={send}
            disabled={!picked.length || sending}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40"
            style={{ background: 'var(--color-primary)' }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Forward size={16} />} {t('chat.fw_send', { n: picked.length })}
          </button>
        </div>
      }
    >
      <div className="sticky top-0 z-10 p-3" style={{ background: 'var(--color-surface)' }}>
        <label className="flex items-center gap-2 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
          <Search size={15} className="opacity-50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('chat.fw_search')} className="flex-1 bg-transparent text-sm outline-none" autoFocus />
        </label>
      </div>
      {!list ? (
        <p className="flex justify-center py-10 opacity-60"><Loader2 size={20} className="animate-spin" /></p>
      ) : !shown.length ? (
        <p className="py-10 text-center text-sm opacity-60">{t('chat.fw_none')}</p>
      ) : (
        <>
          {shown.some((x) => x.kind === 'dm') && <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider opacity-50">{t('chat.fw_dms')}</p>}
          {shown.filter((x) => x.kind === 'dm').map(row)}
          {shown.some((x) => x.kind === 'channel') && <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider opacity-50">{t('chat.fw_groups')}</p>}
          {shown.filter((x) => x.kind === 'channel').map(row)}
        </>
      )}
    </Modal>
  )
}

// ---------- «Данные» сообщения ----------
export function InfoDialog({ supabase, convo, msg, onClose }: {
  supabase: SupabaseClient
  convo: Convo
  msg: { id: string; content: string; created_at: string; sender_id: string; delivered_at?: string | null; read_at?: string | null }
  onClose: () => void
}) {
  const { t, lang } = useI18n()
  const [readers, setReaders] = useState<{ name: string; at: string }[] | null>(null)
  const when = (iso?: string | null) => (iso ? `${fmtDayMonth(new Date(iso), lang)}, ${fmtHM(iso)}` : t('chat.not_yet'))

  useEffect(() => {
    if (convo.kind !== 'channel') return
    let alive = true
    ;(async () => {
      // прочитали те, у кого «последнее прочтение» позже отправки сообщения
      const { data: reads } = await supabase
        .from('channel_reads')
        .select('user_id, last_read_at')
        .eq('channel_id', convo.channelId)
        .gte('last_read_at', msg.created_at)
        .neq('user_id', msg.sender_id)
        .order('last_read_at')
      const ids = (reads || []).map((r) => r.user_id as string)
      const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] }
      const names = new Map((people || []).map((p) => [p.id as string, (p.full_name as string) || '—']))
      if (alive) setReaders((reads || []).map((r) => ({ name: names.get(r.user_id as string) || '—', at: r.last_read_at as string })))
    })()
    return () => {
      alive = false
    }
  }, [supabase, convo, msg])

  const line = (Icon: typeof Check, label: string, value: string, blue?: boolean) => (
    <div className="flex items-center gap-3 px-4 py-3">
      <Icon size={18} className={blue ? 'text-primary' : 'opacity-60'} />
      <span className="flex-1 text-sm font-medium">{label}</span>
      <span className="text-xs opacity-70">{value}</span>
    </div>
  )

  return (
    <Modal title={t('chat.info_title')} onClose={onClose}>
      {msg.content && <p className="mx-4 mt-4 rounded-xl px-3 py-2 text-sm" style={{ background: 'var(--color-bg)' }}>{short(msg.content)}</p>}
      <div className="py-2">
        {line(Check, t('chat.sent'), when(msg.created_at))}
        {convo.kind === 'dm' ? (
          <>
            {line(CheckCheck, t('chat.delivered'), when(msg.delivered_at))}
            {line(CheckCheck, t('chat.read'), when(msg.read_at), !!msg.read_at)}
          </>
        ) : !readers ? (
          <p className="flex justify-center py-6 opacity-60"><Loader2 size={18} className="animate-spin" /></p>
        ) : (
          <div className="border-t" style={{ borderColor: 'var(--color-border)' }}>
            <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider opacity-50">{t('chat.read_by', { n: readers.length })}</p>
            {!readers.length && <p className="px-4 py-3 text-sm opacity-60">{t('chat.read_none')}</p>}
            {readers.map((r, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                <CheckCheck size={16} className="text-primary" />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="text-xs opacity-60">{when(r.at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

// ---------- список избранного в этом чате ----------
export function StarredDialog({ stars, onClose }: { stars: StarRow[]; onClose: () => void }) {
  const { t, lang } = useI18n()
  const sorted = [...stars].sort((a, b) => b.at.localeCompare(a.at))
  return (
    <Modal title={t('chat.starred')} onClose={onClose}>
      {!sorted.length ? (
        <p className="px-6 py-10 text-center text-sm opacity-60">{t('chat.starred_empty')}</p>
      ) : (
        sorted.map((s) => (
          <button
            key={s.msgId}
            type="button"
            onClick={() => {
              onClose()
              setTimeout(() => jumpToMessage(s.msgId), 150)
            }}
            className="flex w-full items-start gap-3 border-b px-4 py-3 text-left hover:bg-black/5"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <Star size={15} className="mt-0.5 shrink-0 text-amber-500" fill="currentColor" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{short(s.text) || '📎'}</span>
              {s.at && <span className="mt-0.5 block text-[11px] opacity-60">{fmtDayMonth(new Date(s.at), lang)}, {fmtHM(s.at)}</span>}
            </span>
          </button>
        ))
      )}
    </Modal>
  )
}
