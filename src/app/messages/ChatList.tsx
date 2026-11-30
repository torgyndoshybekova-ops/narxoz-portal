'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Search, Plus, Users, Check, CheckCheck, X as XIcon, MessageSquare, Megaphone } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM, fmtHM } from '@/lib/i18n/units'
import Avatar from '@/components/Avatar'
import { privateChannel } from '@/lib/privateChannel'
import { DELETED_MARK, messagePreview } from '@/lib/events'
import CallLog from '@/components/calls/CallLog'

export type ChatItem = {
  kind: 'dm' | 'group'
  id: string
  name: string
  sub: string
  role?: string
  avatar_url?: string | null
  unread: number
  last: { content: string; created_at: string; mine: boolean; sender?: string | null; status?: 'read' | 'delivered' | 'sent' } | null
}

type Filter = 'all' | 'dm' | 'group' | 'unread' | 'calls'
type Typing = Record<string, { name: string; at: number }>

const key = (k: ChatItem['kind'], id: string) => `${k}:${id}`

// открыли вкладку «Звонки» — пропущенные до этого момента больше не подсвечиваем
function markCallsSeen() {
  try {
    localStorage.setItem('calls-seen', String(Date.now()))
  } catch {}
}

function Dots() {
  return (
    <span className="inline-flex items-center gap-[3px]">
      {[0, 150, 300].map((d) => (
        <span key={d} className="typing-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--color-primary)', animationDelay: `${d}ms` }} />
      ))}
    </span>
  )
}

export default function ChatList({ me, myName, items: initial }: { me: string; myName: string; items: ChatItem[] }) {
  const { t } = useI18n()
  const [items, setItems] = useState(initial)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  // пропущенные звонки с прошлого открытия вкладки «Звонки» (момент открытия хранится в браузере)
  const [missed, setMissed] = useState(0)
  useEffect(() => {
    let alive = true
    let seen = Date.now() - 7 * 864e5
    try {
      seen = Math.max(seen, Number(localStorage.getItem('calls-seen')) || 0)
    } catch {}
    void createClient()
      .from('calls')
      .select('id', { count: 'exact', head: true })
      .eq('callee_id', me)
      .is('answered_at', null)
      .neq('status', 'declined')
      .gt('created_at', new Date(seen).toISOString())
      .then(({ count }) => {
        if (alive) setMissed(count ?? 0)
      })
    return () => {
      alive = false
    }
  }, [me])
  const pick = (f: Filter) => {
    setFilter(f)
    if (f === 'calls') {
      setMissed(0)
      markCallsSeen()
    }
  }
  const [typing, setTyping] = useState<Typing>({})
  const [flash, setFlash] = useState<string | null>(null)
  const [today] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }))
  const names = useRef(new Map<string, string>())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const groupIds = useMemo(() => initial.filter((i) => i.kind === 'group').map((i) => i.id).join(','), [initial])
  const dmIds = useMemo(() => initial.filter((i) => i.kind === 'dm').map((i) => i.id).join(','), [initial])

  // «печатает…» гаснет сам через 4 секунды без новых сигналов
  function markTyping(k: string, name: string) {
    setTyping((m) => ({ ...m, [k]: { name, at: Date.now() } }))
    const old = timers.current.get(k)
    if (old) clearTimeout(old)
    timers.current.set(
      k,
      setTimeout(() => setTyping((m) => {
        const n = { ...m }
        delete n[k]
        return n
      }), 4000),
    )
  }
  function stopTyping(k: string) {
    setTyping((m) => {
      if (!m[k]) return m
      const n = { ...m }
      delete n[k]
      return n
    })
  }

  function bump(k: string, patch: (it: ChatItem) => ChatItem) {
    setItems((list) => list.map((it) => (key(it.kind, it.id) === k ? patch(it) : it)))
    setFlash(k)
    setTimeout(() => setFlash((f) => (f === k ? null : f)), 900)
  }

  useEffect(() => {
    const supabase = createClient()
    for (const it of initial) if (it.kind === 'dm') names.current.set(it.id, it.name)
    const nameOf = async (id: string) => {
      if (names.current.has(id)) return names.current.get(id)!
      const { data } = await supabase.from('profiles').select('full_name').eq('id', id).maybeSingle()
      const n = data?.full_name || t('msg.13')
      names.current.set(id, n)
      return n
    }

    const live = supabase
      .channel(`chatlist-${me}`)
      // личные сообщения: новое сообщение поднимает чат наверх и увеличивает счётчик
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, (p) => {
        const m = p.new as { sender_id: string; recipient_id: string; content: string; created_at: string }
        const other = m.sender_id === me ? m.recipient_id : m.recipient_id === me ? m.sender_id : null
        if (!other) return
        const k = key('dm', other)
        if (m.sender_id !== me) stopTyping(k)
        bump(k, (it) => ({
          ...it,
          unread: m.sender_id === me ? it.unread : it.unread + 1,
          last: { content: m.content, created_at: m.created_at, mine: m.sender_id === me, status: 'sent' },
        }))
      })
      // галочки «доставлено / прочитано» у моего последнего сообщения
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages' }, (p) => {
        const m = p.new as { sender_id: string; recipient_id: string; created_at: string; read_at: string | null; delivered_at: string | null }
        if (m.sender_id !== me) return
        setItems((list) =>
          list.map((it) =>
            it.kind === 'dm' && it.id === m.recipient_id && it.last?.mine && it.last.created_at === m.created_at
              ? { ...it, last: { ...it.last, status: m.read_at ? 'read' : m.delivered_at ? 'delivered' : 'sent' } }
              : it,
          ),
        )
      })
      // групповые чаты
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (p) => {
        const m = p.new as { channel_id: string; sender_id: string; content: string; created_at: string }
        const k = key('group', m.channel_id)
        const sender = m.sender_id === me ? null : await nameOf(m.sender_id)
        if (m.sender_id !== me) stopTyping(k)
        bump(k, (it) => ({
          ...it,
          unread: m.sender_id === me ? it.unread : it.unread + 1,
          last: { content: m.content, created_at: m.created_at, mine: m.sender_id === me, sender },
        }))
      })
      .subscribe()

    // «печатает» в личке: закрытые broadcast-каналы typing-dm:<a>-<b> (только для этих двоих), последние 30 чатов
    const dms = dmIds
      ? dmIds.split(',').slice(0, 30).map((other) =>
          privateChannel(supabase, `typing-dm:${[me, other].sort().join('-')}`, { broadcast: { self: false } }, (c) =>
            c
              .on('broadcast', { event: 'typing' }, async ({ payload }) => {
                if (payload?.from === other) markTyping(key('dm', other), await nameOf(other))
              })
              .on('broadcast', { event: 'stop' }, ({ payload }) => {
                if (payload?.from === other) stopTyping(key('dm', other))
              }),
          ),
        )
      : []

    // «печатает» в группах: закрытые каналы typing-group:<id> — только для участников
    const groups = groupIds
      ? groupIds.split(',').slice(0, 30).map((id) =>
          privateChannel(supabase, `typing-group:${id}`, { broadcast: { self: false } }, (c) =>
            c.on('broadcast', { event: 'typing' }, ({ payload }) => {
              if (payload?.userId && payload.userId !== me) markTyping(key('group', id), String(payload.userName || t('msg.13')).split(/\s+/)[0])
            }),
          ),
        )
      : []

    const tm = timers.current
    return () => {
      void supabase.removeChannel(live)
      groups.forEach((g) => g.remove())
      dms.forEach((d) => d.remove())
      tm.forEach((x) => clearTimeout(x))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, groupIds, dmIds])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return [...items]
      .filter((it) => (filter === 'all' ? true : filter === 'unread' ? it.unread > 0 : it.kind === filter))
      .filter((it) => !s || it.name.toLowerCase().includes(s) || it.last?.content.toLowerCase().includes(s))
      .sort((a, b) => {
        const at = a.last ? new Date(a.last.created_at).getTime() : 0
        const bt = b.last ? new Date(b.last.created_at).getTime() : 0
        return bt - at || (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'group' ? -1 : 1)
      })
  }, [items, q, filter])

  const total = items.reduce((s, i) => s + i.unread, 0)
  const counts: Record<Filter, number> = { calls: missed, all: items.length, dm: items.filter((i) => i.kind === 'dm').length, group: items.filter((i) => i.kind === 'group').length, unread: items.filter((i) => i.unread > 0).length }
  const when = (iso: string) => (new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }) === today ? fmtHM(iso) : fmtDM(iso))

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <div className="mb-5 flex items-end justify-between gap-3">
        {/* подложка под заголовком: цвет берётся от фона (--bg-plate в globals.css), чтобы текст читался на любом фоне */}
        <div className="-mx-2 rounded-xl px-2 py-1 backdrop-blur" style={{ background: 'var(--bg-plate)' }}>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('sched.67')}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {total > 0 ? t('sched.68', { totalUnread: total }) : t('msg.5')}
            <span className="hidden sm:inline"> · {myName}</span>
          </p>
        </div>
        <Link
          href="/messages/new"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-transform hover:-translate-y-0.5"
          style={{ background: 'linear-gradient(135deg, var(--color-primary), #8E0C22)' }}
        >
          <Plus size={16} /> <span>{t('chat.new_group')}</span>
        </Link>
      </div>

      <div className="sticky top-14 z-10 -mx-1 mb-3 space-y-2.5 px-1 pb-2 pt-1 backdrop-blur lg:top-0" style={{ background: 'var(--bg-plate)' }}>
        <label className="flex items-center gap-2 rounded-2xl border px-3.5 py-2.5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
          <Search size={16} className="shrink-0 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('chat.search')} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          {q && (
            <button onClick={() => setQ('')} className="text-gray-400" aria-label="clear">
              <XIcon size={15} />
            </button>
          )}
        </label>
        <div className="flex gap-1.5 overflow-x-auto">
          {(['all', 'dm', 'group', 'unread', 'calls'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => pick(f)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
              style={
                filter === f
                  ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' }
                  : { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
              }
            >
              {f === 'calls' ? t('call.tab') : t(`chat.f_${f}`)}
              {(f !== 'calls' || counts.calls > 0) && (
                <span
                  className="rounded-full px-1.5 text-[10px]"
                  style={
                    f === 'calls' && filter !== f
                      ? { background: '#DC2626', color: '#fff' }
                      : { background: filter === f ? 'rgba(255,255,255,.25)' : 'var(--color-bg)' }
                  }
                >
                  {counts[f]}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        {filter === 'calls' && <CallLog me={me} />}
        {filter !== 'calls' && shown.map((it, i) => {
          const k = key(it.kind, it.id)
          const ty = typing[k]
          const href = it.kind === 'dm' ? `/messages/dm/${it.id}` : `/messages/${it.id}`
          return (
            <Link
              key={k}
              href={href}
              // без «въезда» строк: на iPhone анимация с задержкой иногда не запускалась, и строки оставались невидимыми
              className={`chat-row flex items-center gap-3 px-3.5 py-3 sm:px-4 ${flash === k ? 'chat-flash' : ''}`}
              style={{ borderTop: i ? '1px solid var(--color-border)' : 'none' }}
            >
              {it.kind === 'dm' ? (
                <Avatar name={it.name} role={it.role} avatarUrl={it.avatar_url} size={50} userId={it.id} />
              ) : (
                <span
                  className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full text-white"
                  style={{ background: 'linear-gradient(135deg, var(--color-primary), #8E0C22)' }}
                >
                  {it.sub === t('msg.1') || it.sub === t('msg.2') || it.sub === t('msg.3') ? <Megaphone size={21} /> : <Users size={21} />}
                </span>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <p className="min-w-0 flex-1 truncate font-semibold">{it.name}</p>
                  {it.last && (
                    <span className={`shrink-0 text-[11px] ${it.unread ? 'font-semibold' : 'text-gray-400'}`} style={it.unread ? { color: 'var(--color-primary)' } : undefined}>
                      {when(it.last.created_at)}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <p className="flex min-w-0 flex-1 items-center gap-1 truncate text-[13px] text-gray-500">
                    {ty ? (
                      <span className="chat-typing inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--color-primary)' }}>
                        {it.kind === 'group' ? t('msg.28', { typingUser: ty.name }).replace('...', '') : t('chat.typing')}
                        <Dots />
                      </span>
                    ) : it.last ? (
                      <>
                        {it.last.mine &&
                          (it.last.status === 'read' ? (
                            <CheckCheck size={14} className="shrink-0" style={{ color: 'var(--color-primary)' }} />
                          ) : it.last.status === 'delivered' ? (
                            <CheckCheck size={14} className="shrink-0 text-gray-400" />
                          ) : it.kind === 'dm' ? (
                            <Check size={14} className="shrink-0 text-gray-400" />
                          ) : null)}
                        {it.kind === 'group' && (it.last.mine || it.last.sender) && (
                          <span className="shrink-0 font-medium" style={{ color: 'var(--color-ink)' }}>
                            {it.last.mine ? t('chat.you') : it.last.sender?.split(/\s+/)[0]}:
                          </span>
                        )}
                        <span className={`truncate ${it.last.content === DELETED_MARK ? 'italic' : ''}`}>{it.last.content === DELETED_MARK ? (it.last.mine ? t('chat.del_you') : t('chat.del_other')) : messagePreview(it.last.content)}</span>
                      </>
                    ) : (
                      <span className="truncate">{it.sub}</span>
                    )}
                  </p>
                  {it.unread > 0 && (
                    <span
                      key={it.unread}
                      className="ai-bump inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                      style={{ background: 'var(--color-primary)' }}
                    >
                      {it.unread > 99 ? '99+' : it.unread}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          )
        })}
        {filter !== 'calls' && shown.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-gray-500">
            <MessageSquare size={28} className="text-gray-300" />
            {q ? t('chat.nothing') : filter === 'unread' ? t('msg.5') : t('msg.10')}
          </div>
        )}
      </div>
    </div>
  )
}
