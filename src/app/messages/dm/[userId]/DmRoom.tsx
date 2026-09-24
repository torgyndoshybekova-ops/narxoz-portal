'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Send, Trash2, ArrowLeft, Check, CheckCheck } from 'lucide-react'
import Avatar from '@/components/Avatar'

type DirectMessage = {
  id: string
  content: string
  sender_id: string
  recipient_id: string
  created_at: string
  delivered_at?: string | null
  read_at?: string | null
  pending?: boolean
}

function formatTime(iso: string) {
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

function MessageTicks({ m }: { m: DirectMessage }) {
  if (m.pending) return <Check size={14} className="text-gray-300" />
  if (m.read_at) return <CheckCheck size={14} color="#C41230" />
  if (m.delivered_at) return <CheckCheck size={14} className="text-gray-400" />
  return <Check size={14} className="text-gray-400" />
}

export default function DmRoom({
  currentUserId,
  contactId,
  contactName,
  contactRole,
  initialMessages,
}: {
  currentUserId: string
  contactId: string
  contactName: string
  contactRole?: string | null
  initialMessages: DirectMessage[]
}) {
  const supabase = createClient()
  const [messages, setMessages] = useState<DirectMessage[]>(initialMessages)
  const [text, setText] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  async function markAsReadAndDelivered() {
    await supabase
      .from('direct_messages')
      .update({ read_at: new Date().toISOString(), delivered_at: new Date().toISOString() })
      .eq('recipient_id', currentUserId)
      .eq('sender_id', contactId)
      .is('read_at', null)
  }

  useEffect(() => {
    markAsReadAndDelivered()

    const channel = supabase
      .channel(`dm-${[currentUserId, contactId].sort().join('-')}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const m = payload.new as DirectMessage
          const isThisConversation =
            (m.sender_id === currentUserId && m.recipient_id === contactId) ||
            (m.sender_id === contactId && m.recipient_id === currentUserId)
          if (!isThisConversation) return

          setMessages((prev) => {
            if (prev.some((existing) => existing.id === m.id)) return prev
            return [...prev, m]
          })
          if (m.recipient_id === currentUserId) markAsReadAndDelivered()
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const m = payload.new as DirectMessage
          setMessages((prev) => prev.map((old) => (old.id === m.id ? { ...old, ...m } : old)))
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'direct_messages' },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old.id))
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, contactId, supabase])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return

    const content = text
    setText('')

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const optimisticMsg: DirectMessage = {
      id: tempId,
      content,
      sender_id: currentUserId,
      recipient_id: contactId,
      created_at: new Date().toISOString(),
      delivered_at: null,
      read_at: null,
      pending: true,
    }
    setMessages((prev) => [...prev, optimisticMsg])

    const { data, error } = await supabase
      .from('direct_messages')
      .insert({ sender_id: currentUserId, recipient_id: contactId, content })
      .select()
      .single()

    if (error || !data) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      alert('Не удалось отправить: ' + (error?.message || 'неизвестная ошибка'))
      return
    }

    setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...data, pending: false } : m)))
  }

  async function deleteMessage(id: string) {
    setMessages((prev) => prev.filter((m) => m.id !== id))
    if (id.startsWith('temp-')) return
    const { error } = await supabase.from('direct_messages').delete().eq('id', id)
    if (error) alert('Не удалось удалить: ' + error.message)
  }

  const roleLabel =
    contactRole === 'teacher' ? 'Преподаватель' : contactRole === 'student' ? 'Студент' : contactRole === 'parent' ? 'Родитель' : contactRole === 'guard' ? 'Охранник' : ''

  return (
    <div className="h-screen flex flex-col max-w-2xl">
      <div className="flex items-center gap-3 p-5 sm:p-8 pb-4 shrink-0 max-sm:p-3 max-sm:pb-3 max-sm:border-b max-sm:border-[var(--color-border)] max-sm:bg-[var(--color-surface)]/95 max-sm:backdrop-blur-sm">
        <a href="/messages" className="lg:hidden -ml-1 p-1 text-gray-400" aria-label="Назад">
          <ArrowLeft size={20} />
        </a>
        <Avatar name={contactName} role={contactRole || undefined} size={36} />
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold truncate">{contactName}</h1>
          {roleLabel && <p className="text-xs text-gray-500">{roleLabel}</p>}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 sm:px-8 space-y-1 max-sm:px-3 max-sm:bg-[var(--color-bg)]">
        {messages.map((m, i) => {
          const mine = m.sender_id === currentUserId
          const prev = messages[i - 1]
          const showDateSeparator = !prev || formatDateLabel(prev.created_at) !== formatDateLabel(m.created_at)
          const sameSenderAsPrev = prev && prev.sender_id === m.sender_id && !showDateSeparator
          const isGroupStart = !sameSenderAsPrev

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
                {!mine && (isGroupStart ? <Avatar name={contactName} role={contactRole || undefined} size={28} /> : <div className="w-7 shrink-0" />)}

                <div className={`max-w-[70%] max-sm:max-w-[78%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <div className={`flex items-center gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}>
                    <div
                      className="px-3.5 py-2.5 text-sm relative max-sm:shadow-sm"
                      style={{
                        opacity: m.pending ? 0.6 : 1,
                        ...(mine
                          ? { background: 'var(--color-primary)', color: '#fff', borderRadius: '14px 14px 4px 14px' }
                          : { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px 14px 14px 4px' }),
                      }}
                    >
                      <span className="max-sm:pr-12 inline-block whitespace-pre-wrap break-words">{m.content}</span>

                      {/* Мобильный вариант: время + галочки внутри пузыря, как в Телеграме */}
                      <span
                        className={`hidden max-sm:flex absolute bottom-1 right-2 items-center gap-0.5 text-[10px] select-none ${
                          mine ? 'text-white/80' : 'text-gray-400'
                        }`}
                      >
                        {formatTime(m.created_at)}
                        {mine &&
                          (m.pending ? (
                            <Check size={11} className="text-white/60" />
                          ) : m.read_at ? (
                            <CheckCheck size={11} className="text-red-100" />
                          ) : m.delivered_at ? (
                            <CheckCheck size={11} className="text-white/70" />
                          ) : (
                            <Check size={11} className="text-white/70" />
                          ))}
                      </span>
                    </div>
                    {mine && !m.pending && (
                      <button
                        onClick={() => deleteMessage(m.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-300 hover:text-red-600 shrink-0"
                        aria-label="Удалить сообщение"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  {/* Десктопный вариант: время под пузырём, как было */}
                  <span className="max-sm:hidden flex items-center gap-1 text-[0.7rem] text-gray-400 mt-1 px-1">
                    {formatTime(m.created_at)}
                    {mine && <MessageTicks m={m} />}
                  </span>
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
