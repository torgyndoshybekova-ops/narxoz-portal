'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Send, Trash2, CheckCheck, ChevronRight, Users } from 'lucide-react'
import Avatar from '@/components/Avatar'
import GroupInfoPanel from '@/components/GroupInfoPanel'

type Message = {
  id: string
  content: string
  sender_id: string
  created_at: string
  profiles: { full_name: string | null } | null
  pending?: boolean
}

type Member = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }

function formatTime(iso: string) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

function formatDateLabel(iso: string) {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

  if (sameDay(date, today)) return 'Сегодня'
  if (sameDay(date, yesterday)) return 'Вчера'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

export default function ChatRoom({
  channelId,
  channelName,
  channelType,
  channelDescription,
  isCreator,
  members,
  currentUserId,
  initialMessages,
}: {
  channelId: string
  channelName: string
  channelType?: string
  channelDescription?: string | null
  isCreator?: boolean
  members?: Member[]
  currentUserId: string
  initialMessages: Message[]
}) {
  const supabase = createClient()
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [text, setText] = useState('')
  const [allReadAt, setAllReadAt] = useState<string | null>(null)
  const [showInfo, setShowInfo] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  const isCustom = channelType === 'custom'

  async function markAsRead() {
    await supabase.from('channel_reads').upsert(
      { channel_id: channelId, user_id: currentUserId, last_read_at: new Date().toISOString() },
      { onConflict: 'channel_id,user_id' }
    )
  }

  async function refreshAllReadAt() {
    const { data: recipients } = await supabase.rpc('channel_recipient_ids', { p_channel_id: channelId })
    const otherIds = (recipients || []).map((r: any) => r.user_id).filter((id: string) => id !== currentUserId)

    if (otherIds.length === 0) {
      setAllReadAt(new Date().toISOString())
      return
    }

    const { data: reads } = await supabase
      .from('channel_reads')
      .select('user_id, last_read_at')
      .eq('channel_id', channelId)
      .in('user_id', otherIds)

    if (!reads || reads.length < otherIds.length) {
      setAllReadAt(null)
      return
    }

    const minReadAt = reads.reduce(
      (min, r) => (new Date(r.last_read_at) < new Date(min) ? r.last_read_at : min),
      reads[0].last_read_at
    )
    setAllReadAt(minReadAt)
  }

  useEffect(() => {
    markAsRead()
    refreshAllReadAt()

    const channel = supabase
      .channel(`room-${channelId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` },
        async (payload) => {
          if (payload.new.sender_id === currentUserId) return

          const { data: sender } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', payload.new.sender_id)
            .single()

          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.new.id)) return prev
            return [
              ...prev,
              {
                id: payload.new.id,
                content: payload.new.content,
                sender_id: payload.new.sender_id,
                created_at: payload.new.created_at,
                profiles: sender,
              },
            ]
          })
          markAsRead()
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old.id))
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channel_reads', filter: `channel_id=eq.${channelId}` },
        () => {
          refreshAllReadAt()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, supabase])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return

    const content = text
    setText('')

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        content,
        sender_id: currentUserId,
        created_at: new Date().toISOString(),
        profiles: null,
        pending: true,
      },
    ])

    const { data, error } = await supabase
      .from('messages')
      .insert({ channel_id: channelId, sender_id: currentUserId, content })
      .select()
      .single()

    if (error || !data) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      alert('Не удалось отправить: ' + (error?.message || 'неизвестная ошибка'))
      return
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === tempId ? { ...m, id: data.id, created_at: data.created_at, pending: false } : m))
    )
  }

  async function deleteMessage(id: string) {
    setMessages((prev) => prev.filter((m) => m.id !== id))
    if (id.startsWith('temp-')) return
    const { error } = await supabase.from('messages').delete().eq('id', id)
    if (error) alert('Не удалось удалить: ' + error.message)
  }

  return (
    <div className="h-screen flex flex-col max-w-2xl">
      <button
        onClick={() => isCustom && setShowInfo(true)}
        disabled={!isCustom}
        className="p-5 sm:p-8 pb-4 shrink-0 text-left flex items-center justify-between gap-2 disabled:cursor-default max-sm:p-3 max-sm:pb-3 max-sm:border-b max-sm:border-[var(--color-border)] max-sm:bg-[var(--color-surface)]/95 max-sm:backdrop-blur-sm"
      >
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold truncate">{channelName}</h1>
          {isCustom && members && (
            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
              <Users size={12} />
              {members.length} {members.length === 1 ? 'участник' : 'участников'}
            </p>
          )}
        </div>
        {isCustom && <ChevronRight size={18} className="text-gray-300 shrink-0" />}
      </button>

      {showInfo && isCustom && (
        <GroupInfoPanel
          channelId={channelId}
          channelName={channelName}
          description={channelDescription || null}
          isCreator={!!isCreator}
          members={members || []}
          onClose={() => setShowInfo(false)}
        />
      )}

      <div className="flex-1 overflow-y-auto px-5 sm:px-8 space-y-1 max-sm:px-3 max-sm:bg-[var(--color-bg)]">
        {messages.map((m, i) => {
          const mine = m.sender_id === currentUserId
          const prev = messages[i - 1]
          const showDateSeparator = !prev || formatDateLabel(prev.created_at) !== formatDateLabel(m.created_at)
          const sameSenderAsPrev = prev && prev.sender_id === m.sender_id && !showDateSeparator
          const isGroupStart = !sameSenderAsPrev

          const readByAll = mine && !m.pending && allReadAt && new Date(allReadAt) >= new Date(m.created_at)

          return (
            <div key={m.id}>
              {showDateSeparator && (
                <div className="flex items-center gap-3 my-4">
                  <div className="flex-1 h-px" style={{ background: 'var(--color-border)' }} />
                  <span className="text-xs font-medium text-gray-400">{formatDateLabel(m.created_at)}</span>
                  <div className="flex-1 h-px" style={{ background: 'var(--color-border)' }} />
                </div>
              )}

              <div className={`group flex items-end gap-2.5 ${mine ? 'flex-row-reverse' : ''} ${isGroupStart ? 'mt-3' : 'mt-0.5'}`}>
                {!mine && (isGroupStart ? <Avatar name={m.profiles?.full_name || '?'} size={28} /> : <div className="w-7 shrink-0" />)}

                <div className={`max-w-[75%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  {!mine && isGroupStart && (
                    <p className="text-[11px] font-semibold text-red-400 mb-0.5 px-1">{m.profiles?.full_name || 'Пользователь'}</p>
                  )}

                  <div className={`flex items-center gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}>
                    <div
                      className="px-3 py-2 text-sm relative max-sm:shadow-sm"
                      style={{
                        opacity: m.pending ? 0.6 : 1,
                        ...(mine
                          ? { background: 'var(--color-primary)', color: '#fff', borderRadius: '14px 14px 4px 14px' }
                          : { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px 14px 14px 4px' }),
                      }}
                    >
                      <span className="pr-12 inline-block whitespace-pre-wrap break-words">{m.content}</span>
                      
                      {/* Время и галочки WhatsApp-style внутри облачка */}
                      <span className={`absolute bottom-1 right-2 flex items-center gap-0.5 text-[10px] select-none ${mine ? 'text-white/80' : 'text-gray-400'}`}>
                        {formatTime(m.created_at)}
                        {mine && (
                          <CheckCheck
                            size={12}
                            className={readByAll ? 'text-red-200' : 'text-white/60'}
                          />
                        )}
                      </span>
                    </div>

                    {mine && !m.pending && (
                      <button
                        onClick={() => deleteMessage(m.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-400 hover:text-red-500 shrink-0 p-1"
                        aria-label="Удалить сообщение"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
        {messages.length === 0 && (
          <p className="text-gray-400 text-center py-12 text-sm">Пока нет сообщений — начните разговор</p>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={sendMessage}
        className="flex gap-2 p-5 sm:p-8 pt-4 shrink-0 max-sm:p-3 max-sm:border-t max-sm:border-[var(--color-border)] max-sm:bg-[var(--color-surface)] max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Написать сообщение..."
          className="flex-1 border rounded-full px-4 py-2.5 text-sm focus:outline-none focus:ring-2 max-sm:py-3 max-sm:text-base"
          style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
        />
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0 disabled:opacity-40 max-sm:w-11 max-sm:h-11"
          style={{ background: 'var(--color-primary)' }}
          disabled={!text.trim()}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
