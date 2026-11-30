'use client'

import { notifyError } from '@/lib/notify'
import Link from 'next/link'
import EventCard from '@/components/EventCard'
import { parseEventMessage, messagePreview } from '@/lib/events'
import { parsePollMessage, pollToken } from '@/lib/polls'
import PollCard from '@/components/chat/PollCard'
import PollCreator from '@/components/chat/PollCreator'
import ChatInput from '@/components/chat/ChatInput'

import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import SignedFile from '@/components/SignedFile'
import { chatFileType, CHAT_ACCEPT } from '@/lib/chatFiles'
import { createClient } from '@/lib/supabase/client'
import { Send, Trash2, ArrowLeft, Check, CheckCheck, Paperclip, Reply, X, FileText, Download, Star, Pin, Forward, MoreHorizontal, Ban, BarChart3 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { useChatExtras, PinnedBar, SelectBar, ForwardDialog, InfoDialog, StarredDialog, type FwdMsg } from '@/components/chat/ChatExtras'
import Avatar from '@/components/Avatar'
import TypingIndicator from '@/components/TypingIndicator'
import EmojiPicker from '@/components/EmojiPicker'
import MessageSheet, { useLongPress } from '@/components/MessageSheet'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import type { Lang, TFn } from '@/lib/i18n/dict'
import { fmtHM, fmtDayMonth } from '@/lib/i18n/units'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { privateChannel } from '@/lib/privateChannel'
import { CallButtons } from '@/components/calls/CallProvider'

type Reaction = {
  emoji: string
  count: number
  users: string[]
}

type DirectMessage = {
  id: string
  content: string
  sender_id: string
  recipient_id: string
  created_at: string
  delivered_at?: string | null
  read_at?: string | null
  reply_to_id?: string | null
  reply_to?: { id: string; content: string } | null
  file_url?: string | null
  file_type?: string | null
  file_name?: string | null
  reactions?: Reaction[]
  pending?: boolean
  deleted_at?: string | null
  forwarded?: boolean
}

function formatTime(iso: string, _lang?: Lang) {
  if (!iso) return ''
  return fmtHM(iso)
}

function formatDateLabel(iso: string, t: TFn, lang: Lang) {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

  if (sameDay(date, today)) return t('msg.11')
  if (sameDay(date, yesterday)) return t('msg.12')
  return fmtDayMonth(date, lang)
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
  const { t, lang } = useI18n()
  const supabase = createClient()
  const [messages, setMessages] = useState<DirectMessage[]>(initialMessages)
  const [text, setText] = useState('')
  const [showPoll, setShowPoll] = useState(false)
  const [contactIsTyping, setContactIsTyping] = useState(false)

  const [replyingTo, setReplyingTo] = useState<DirectMessage | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [activeEmojiPickerMsgId, setActiveEmojiPickerMsgId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ msg: DirectMessage; rect: DOMRect } | null>(null)
  // как в WhatsApp: выбор нескольких, пересылка, «Данные», избранное, закрепы
  const [selected, setSelected] = useState<string[] | null>(null)
  const [forwardMsgs, setForwardMsgs] = useState<FwdMsg[] | null>(null)
  const [infoMsg, setInfoMsg] = useState<DirectMessage | null>(null)
  const [showStarred, setShowStarred] = useState(false)
  const press = useLongPress<DirectMessage>((msg, rect) => {
    if (!msg.id.startsWith('temp-') && !selected) setSheet({ msg, rect })
  })

  const bottomRef = useRef<HTMLDivElement>(null)
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTypingSentRef = useRef<number>(0)

  const typingKey = [currentUserId, contactId].sort().join('-')
  const convo = useMemo(() => ({ kind: 'dm' as const, me: currentUserId, contactId }), [currentUserId, contactId])
  const extras = useChatExtras(supabase, convo)
  const toggleSelect = (id: string) => setSelected((s) => (s ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : s))
  const selectedMsgs = selected ? messages.filter((m) => selected.includes(m.id)) : []
  const toFwd = (list: DirectMessage[]): FwdMsg[] => list.map((m) => ({ content: m.content, file_url: m.file_url, file_type: m.file_type, file_name: m.file_name }))
  async function deleteSelected() {
    if (!selectedMsgs.length || !window.confirm(t('chat.del_many', { n: selectedMsgs.length }))) return
    const ids = selectedMsgs.map((m) => m.id)
    // как в WhatsApp: вместо исчезновения — заглушка «Вы удалили это сообщение»
    const mine = selectedMsgs.filter((m) => m.sender_id === currentUserId && !m.deleted_at).map((m) => m.id)
    const res = await Promise.all(mine.map((id) => supabase.rpc('message_soft_delete', { p_kind: 'dm', p_id: id })))
    const failed = res.find((r) => r.error)
    if (failed?.error) return notifyError(t('msg.19') + dbMsg(failed.error.message, t))
    const at = new Date().toISOString()
    setMessages((prev) => prev.map((m) => (mine.includes(m.id) ? { ...m, deleted_at: at, content: '', file_url: null, file_type: null, file_name: null, reactions: [] } : m)))
    setSelected(null)
  }
  // «печатает» — через закрытый broadcast-канал без записи в базу; войти в него могут только эти двое
  const typingChanRef = useRef<RealtimeChannel | null>(null)

  // id сообщений этого диалога — реакции запрашиваем только к ним, а не ко всем доступным
  const msgIdsRef = useRef<string[]>([])
  useEffect(() => {
    msgIdsRef.current = messages.filter((m) => !m.id.startsWith('temp-')).map((m) => m.id).slice(-300)
  }, [messages])

  const fetchReactions = useCallback(async () => {
    const ids = msgIdsRef.current
    if (!ids.length) return
    const { data } = await supabase
      .from('direct_message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', ids)

    if (!data) return

    setMessages((prev) =>
      prev.map((m) => {
        const mReactions = data.filter((r) => r.message_id === m.id)
        const grouped: { [emoji: string]: string[] } = {}
        mReactions.forEach((r) => {
          if (!grouped[r.emoji]) grouped[r.emoji] = []
          grouped[r.emoji].push(r.user_id)
        })

        const reactions: Reaction[] = Object.keys(grouped).map((emoji) => ({
          emoji,
          count: grouped[emoji].length,
          users: grouped[emoji],
        }))

        return { ...m, reactions }
      })
    )
  }, [supabase])

  useEffect(() => {
    const id = requestAnimationFrame(() => { void fetchReactions() })
    return () => cancelAnimationFrame(id)
  }, [fetchReactions])

  async function toggleReaction(messageId: string, emoji: string) {
    setActiveEmojiPickerMsgId(null)

    const targetMsg = messages.find((m) => m.id === messageId)
    if (!targetMsg) return

    const existingReaction = targetMsg.reactions?.find((r) => r.emoji === emoji && r.users.includes(currentUserId))

    if (existingReaction) {
      await supabase
        .from('direct_message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', currentUserId)
        .eq('emoji', emoji)
    } else {
      // база сама заменит мою прежнюю реакцию на этом сообщении (одна реакция от человека)
      await supabase.from('direct_message_reactions').insert({
        message_id: messageId,
        user_id: currentUserId,
        emoji,
      })
    }
    void fetchReactions()
  }

  async function markAsReadAndDelivered() {
    await supabase
      .from('direct_messages')
      .update({ read_at: new Date().toISOString(), delivered_at: new Date().toISOString() })
      .eq('recipient_id', currentUserId)
      .eq('sender_id', contactId)
      .is('read_at', null)
  }

  function handleTextChange(value: string) {
    setText(value)
    const now = Date.now()
    if (now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now
      void typingChanRef.current?.send({ type: 'broadcast', event: 'typing', payload: { from: currentUserId } })
    }
  }

  useEffect(() => {
    markAsReadAndDelivered()

    const channel = supabase
      .channel(`dm-realtime-${typingKey}`)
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
            // убираем одно своё временное сообщение с тем же текстом (чужое с таким же текстом не трогаем)
            const idx = m.sender_id === currentUserId ? prev.findIndex((item) => item.id.startsWith('temp-') && item.content === m.content) : -1
            const filtered = idx >= 0 ? prev.filter((_, i) => i !== idx) : prev
            return [...filtered, m]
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_message_reactions' },
        () => {
          fetchReactions()
        }
      )
      .subscribe()

    const typingChan = privateChannel(
      supabase,
      `typing-dm:${typingKey}`,
      { broadcast: { self: false } },
      (c) =>
        c
          .on('broadcast', { event: 'typing' }, ({ payload }) => {
            if (payload?.from !== contactId) return
            setContactIsTyping(true)
            if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
            typingStopTimerRef.current = setTimeout(() => setContactIsTyping(false), 3000)
          })
          .on('broadcast', { event: 'stop' }, ({ payload }) => {
            if (payload?.from === contactId) setContactIsTyping(false)
          }),
      (c) => {
        typingChanRef.current = c
      },
    )

    return () => {
      supabase.removeChannel(channel)
      typingChan.remove()
      typingChanRef.current = null
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
    }
  }, [currentUserId, contactId, typingKey, fetchReactions, supabase])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, contactIsTyping])

  async function uploadSelectedFile(): Promise<{ url: string; type: string; name: string } | null> {
    if (!selectedFile) return null
    setUploading(true)

    try {
      const kind = chatFileType(selectedFile.name)
      if (!kind) throw new Error(t('msg.file_type'))
      const ext = kind.ext
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const filePath = `dm-${typingKey}/${fileName}`

      const { error } = await supabase.storage.from('chat-attachments').upload(filePath, selectedFile, { contentType: kind.mime })
      if (error) throw error

      const { data: publicUrlData } = supabase.storage.from('chat-attachments').getPublicUrl(filePath)

      return {
        url: publicUrlData.publicUrl,
        type: kind.image ? 'image' : 'file',
        name: selectedFile.name,
      }
    } catch (err) {
      notifyError(t('msg.35') + dbMsg(err instanceof Error ? err.message : String(err), t))
      return null
    } finally {
      setUploading(false)
    }
  }

  // override — готовый текст (например, токен опроса): поле ввода и вложение тогда не трогаем
  async function sendMessage(e?: React.FormEvent, override?: string) {
    e?.preventDefault()
    if (override === undefined && !text.trim() && !selectedFile) return
    if (uploading) return

    let fileData = null
    if (override === undefined && selectedFile) {
      fileData = await uploadSelectedFile()
      // файл не загрузился, а текста нет — пустое сообщение не отправляем (ошибку уже показали)
      if (!fileData && !text.trim()) return
    }

    const content = override ?? text
    const replyTarget = replyingTo
    if (override === undefined) {
      setText('')
      setSelectedFile(null)
    }
    setReplyingTo(null)

    void typingChanRef.current?.send({ type: 'broadcast', event: 'stop', payload: { from: currentUserId } })
    lastTypingSentRef.current = 0

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const optimisticMsg: DirectMessage = {
      id: tempId,
      content,
      sender_id: currentUserId,
      recipient_id: contactId,
      created_at: new Date().toISOString(),
      reply_to_id: replyTarget?.id || null,
      reply_to: replyTarget ? { id: replyTarget.id, content: replyTarget.content } : null,
      file_url: fileData?.url || null,
      file_type: fileData?.type || null,
      file_name: fileData?.name || null,
      pending: true,
    }
    setMessages((prev) => [...prev, optimisticMsg])

    const { data: saved, error } = await supabase.from('direct_messages').insert({
      sender_id: currentUserId,
      recipient_id: contactId,
      content,
      reply_to_id: replyTarget?.id || null,
      file_url: fileData?.url || null,
      file_type: fileData?.type || null,
      file_name: fileData?.name || null,
    }).select('*').single()

    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      notifyError(t('msg.17') + dbMsg(error.message, t))
      return false
    }
    // база подтвердила: временное сообщение заменяем настоящим (если realtime его ещё не принёс)
    if (saved) {
      const real = saved as DirectMessage
      setMessages((prev) => prev.some((m) => m.id === real.id) ? prev.filter((m) => m.id !== tempId) : prev.map((m) => (m.id === tempId ? { ...m, ...real, pending: false } : m)))
    }
    return true
  }

  // опрос: сначала строка polls (права проверяет база), потом обычное сообщение с токеном
  async function createPoll(question: string, options: string[], multi: boolean) {
    const { data, error } = await supabase.from('polls')
      .insert({ dm_peer: contactId, created_by: currentUserId, question, options, multi }).select('id').single()
    if (error || !data) {
      notifyError(t('msg.17') + dbMsg(error?.message, t))
      return false
    }
    return (await sendMessage(undefined, pollToken(data.id, question))) === true
  }

  async function deleteMessage(id: string) {
    if (!window.confirm(t('msg.del_confirm'))) return
    if (id.startsWith('temp-')) return setMessages((prev) => prev.filter((m) => m.id !== id))
    const before = messages.find((m) => m.id === id)
    // как в WhatsApp: сообщение остаётся заглушкой «Вы удалили это сообщение», у собеседника — «Это сообщение удалено»
    const at = new Date().toISOString()
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, deleted_at: at, content: '', file_url: null, file_type: null, file_name: null, reactions: [] } : m)))
    const { error } = await supabase.rpc('message_soft_delete', { p_kind: 'dm', p_id: id })
    if (error) {
      if (before) setMessages((prev) => prev.map((m) => (m.id === id ? before : m)))
      notifyError(t('msg.19') + dbMsg(error.message, t))
    }
  }


  return (
    <div className="h-[calc(100dvh-3.5rem)] lg:h-dvh flex flex-col w-full relative overflow-hidden bg-transparent">
      <MessageSheet
        open={!!sheet}
        rect={sheet?.rect ?? null}
        mine={sheet?.msg.sender_id === currentUserId}
        myReactions={sheet?.msg.reactions?.filter((r) => r.users.includes(currentUserId)).map((r) => r.emoji) ?? []}
        canCopy={!!sheet?.msg.content}
        canDelete={sheet?.msg.sender_id === currentUserId}
        onReact={(emoji) => {
          if (sheet) toggleReaction(sheet.msg.id, emoji)
          setSheet(null)
        }}
        onReply={() => {
          if (sheet) setReplyingTo(sheet.msg)
          setSheet(null)
        }}
        onCopy={() => {
          if (sheet?.msg.content) navigator.clipboard?.writeText(messagePreview(sheet.msg.content))
          setSheet(null)
        }}
        onDelete={() => {
          if (sheet) deleteMessage(sheet.msg.id)
          setSheet(null)
        }}
        onMore={() => {
          if (sheet) setActiveEmojiPickerMsgId(sheet.msg.id)
          setSheet(null)
        }}
        onClose={() => setSheet(null)}
        onForward={() => {
          if (sheet) setForwardMsgs(toFwd([sheet.msg]))
          setSheet(null)
        }}
        pinned={!!sheet && extras.pinnedIds.has(sheet.msg.id)}
        onPin={() => {
          if (sheet) void extras.togglePin(sheet.msg.id)
          setSheet(null)
        }}
        starred={!!sheet && extras.starredIds.has(sheet.msg.id)}
        onStar={() => {
          if (sheet) void extras.toggleStars([sheet.msg.id])
          setSheet(null)
        }}
        onInfo={sheet?.msg.sender_id === currentUserId ? () => {
          if (sheet) setInfoMsg(sheet.msg)
          setSheet(null)
        } : undefined}
        onSelect={() => {
          if (sheet) setSelected([sheet.msg.id])
          setSheet(null)
        }}
      />

      {forwardMsgs && <ForwardDialog supabase={supabase} me={currentUserId} msgs={forwardMsgs} onClose={() => setForwardMsgs(null)} />}
      {infoMsg && <InfoDialog supabase={supabase} convo={convo} msg={infoMsg} onClose={() => setInfoMsg(null)} />}
      {showStarred && <StarredDialog stars={extras.stars} onClose={() => setShowStarred(false)} />}

      {selected ? (
        <SelectBar
          dark
          count={selected.length}
          canDelete={selectedMsgs.length > 0 && selectedMsgs.every((m) => m.sender_id === currentUserId)}
          allStarred={selected.length > 0 && selected.every((id) => extras.starredIds.has(id))}
          onCancel={() => setSelected(null)}
          onStar={() => void extras.toggleStars(selected)}
          onCopy={() => {
            void navigator.clipboard?.writeText(selectedMsgs.map((m) => m.content).filter(Boolean).join('\n'))
            notify(t('chat.copied'))
            setSelected(null)
          }}
          onForward={() => setForwardMsgs(toFwd(selectedMsgs))}
          onDelete={() => void deleteSelected()}
        />
      ) : (
      /* Шапка чата — стеклянный полупрозрачный стиль */
      <div className="flex items-center gap-3 p-4 sm:p-5 shrink-0 relative z-10 bg-black/20 backdrop-blur-xl border-b border-white/10 text-white">
        <Link href="/messages" className="-ml-1 p-1 text-gray-300 hover:text-white" aria-label={t('msg.20')}>
          <ArrowLeft size={20} />
        </Link>
        <a href={`/u/${contactId}`} className="flex min-w-0 items-center gap-3 hover:opacity-90">
          <Avatar name={contactName} role={contactRole || undefined} size={38} userId={contactId} />
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold truncate text-white drop-shadow-sm">{contactName}</h1>
            {contactRole && <p className="text-[11px] text-gray-300 truncate">{contactRole}</p>}
          </div>
        </a>
        {/* звонок: база пустит, только если этому человеку можно писать */}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <CallButtons peer={{ id: contactId, name: contactName, role: contactRole }} />
          <button type="button" onClick={() => setShowStarred(true)} className="rounded-full p-2 text-gray-300 hover:bg-white/10 hover:text-white" title={t('chat.starred')} aria-label={t('chat.starred')}>
            <Star size={18} />
          </button>
        </div>
      </div>
      )}

      <PinnedBar dark pins={extras.pins} canUnpin onUnpin={(id) => void extras.unpin(id)} />

      {/* Область сообщений */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-1 relative z-10">
        {messages.map((m, i) => {
          const mine = m.sender_id === currentUserId
          const prev = messages[i - 1]
          const showDateSeparator = !prev || formatDateLabel(prev.created_at, t, lang) !== formatDateLabel(m.created_at, t, lang)
          const sameSenderAsPrev = prev && prev.sender_id === m.sender_id && !showDateSeparator
          const isGroupStart = !sameSenderAsPrev
          const replyTargetMsg = m.reply_to_id ? messages.find((item) => item.id === m.reply_to_id) : null

          return (
            <div key={m.id} id={`msg-${m.id}`} className="relative">
              {showDateSeparator && (
                <div className="flex items-center gap-3 my-5">
                  <div className="flex-1 h-px bg-white/10" />
                  <span className="text-[11px] font-semibold text-gray-300 bg-black/30 px-3 py-1 rounded-full backdrop-blur-md border border-white/10">
                    {formatDateLabel(m.created_at, t, lang)}
                  </span>
                  <div className="flex-1 h-px bg-white/10" />
                </div>
              )}

              <div
                className={`group flex items-end gap-2.5 ${mine ? 'flex-row-reverse' : ''} ${isGroupStart ? 'mt-3' : 'mt-0.5'} ${selected ? 'cursor-pointer rounded-xl' : ''}`}
                style={selected?.includes(m.id) ? { background: 'color-mix(in srgb, var(--color-primary) 18%, transparent)' } : undefined}
                onClickCapture={selected ? (e) => { e.preventDefault(); e.stopPropagation(); if (!m.id.startsWith('temp-')) toggleSelect(m.id) } : undefined}
              >
                {selected && (
                  <span className="mb-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2" style={selected.includes(m.id) ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'rgba(255,255,255,.5)' }}>
                    {selected.includes(m.id) && <Check size={12} strokeWidth={3} />}
                  </span>
                )}
                {!mine && (isGroupStart ? <Avatar name={contactName} role={contactRole || undefined} size={28} /> : <div className="w-7 shrink-0" />)}

                <div className={`max-w-[75%] max-sm:max-w-[85%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <div className={`flex items-center gap-1.5 relative ${mine ? 'flex-row-reverse' : ''}`}>
                    {m.deleted_at ? (
                      // удалённое сообщение — как в WhatsApp
                      <div className={`flex items-center gap-1.5 rounded-[18px] border px-4 py-2.5 text-sm italic border-white/15 bg-black/30 text-gray-300 ${mine ? 'rounded-br-[4px]' : 'rounded-bl-[4px]'}`}>
                        <Ban size={14} className="shrink-0 opacity-70" />
                        {mine ? t('chat.del_you') : t('chat.del_other')}
                      </div>
                    ) : (
                    <div
                      {...press.bind(m)}
                      className={`msg-press px-4 py-2.5 text-sm relative shadow-md transition-all ${
                        mine
                          ? 'bg-primary text-white rounded-[18px] rounded-br-[4px]'
                          : 'bg-black/40 backdrop-blur-md text-white border border-white/15 rounded-[18px] rounded-bl-[4px]'
                      }`}
                      style={{ opacity: m.pending ? 0.6 : 1 }}
                    >
                      {m.forwarded && (
                        <p className="mb-1 flex items-center gap-1 text-[11px] italic opacity-75"><Forward size={12} /> {t('chat.forwarded')}</p>
                      )}
                      {(replyTargetMsg || m.reply_to) && (
                        <div className={`mb-1.5 pl-2.5 border-l-2 text-xs rounded py-1 ${mine ? 'border-white/80 bg-black/20 text-white' : 'border-primary bg-white/10 text-gray-200'}`}>
                          <p className="truncate max-w-[200px] text-[11px] font-medium opacity-90">
                            {messagePreview(replyTargetMsg?.content || m.reply_to?.content) || t('msg.23')}
                          </p>
                        </div>
                      )}

                      {m.file_url && (
                        <SignedFile url={m.file_url} download={m.file_type === 'image' ? undefined : m.file_name || 'file'}>{(src) => (
                        <div className="mb-2">
                          {m.file_type === 'image' ? (
                            <a href={src} target="_blank" rel="noreferrer">
                              <img src={src} alt={t('msg.24')} className="max-w-[220px] max-h-[220px] rounded-lg object-cover border border-white/10" />
                            </a>
                          ) : (
                            <a href={src} target="_blank" rel="noreferrer" className="flex items-center gap-2 p-2 rounded-lg bg-black/30 border border-white/10 text-xs text-white hover:bg-black/50">
                              <FileText size={16} />
                              <span className="truncate max-w-[130px]">{m.file_name || t('msg.36')}</span>
                              <Download size={14} className="ml-auto opacity-70" />
                            </a>
                          )}
                        </div>
                        )}</SignedFile>
                      )}

                      {(() => {
                        const poll = parsePollMessage(m.content)
                        if (poll) return <PollCard pollId={poll.id} mine={m.sender_id === currentUserId} currentUserId={currentUserId} />
                        const ev = parseEventMessage(m.content)
                        return ev ? (
                          <EventCard eventId={ev.id} userId={currentUserId} />
                        ) : (
                          m.content && <span className="inline-block whitespace-pre-wrap break-words leading-relaxed">{m.content}</span>
                        )
                      })()}
                    </div>
                    )}

                    <div className={`${m.deleted_at ? 'hidden' : ''} opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden transition-opacity flex items-center gap-1 shrink-0`}>
                      {/* все действия: переслать, закрепить, избранное, инфо, выбрать (на телефоне — долгое нажатие) */}
                      {!m.id.startsWith('temp-') && !selected && (
                        <button
                          onClick={(e) => {
                            const bubble = e.currentTarget.parentElement?.previousElementSibling as HTMLElement | null
                            setSheet({ msg: m, rect: (bubble ?? e.currentTarget).getBoundingClientRect() })
                          }}
                          className="p-1.5 rounded-full text-gray-400 hover:text-[var(--color-text)] hover:bg-white/10"
                          title={t('chat.more')}
                          aria-label={t('chat.more')}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                      )}
                      <button onClick={() => setReplyingTo(m)} className="p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-white/10" title={t('adm.80')}>
                        <Reply size={14} />
                      </button>
                      <button onClick={() => setActiveEmojiPickerMsgId(activeEmojiPickerMsgId === m.id ? null : m.id)} className="p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-white/10 text-xs" title={t('msg.26')}>
                        😊
                      </button>
                      {mine && !m.pending && (
                        <button onClick={() => deleteMessage(m.id)} className="p-1.5 rounded-full text-gray-400 hover:text-red-400 hover:bg-white/10" title={t('msg.27')}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {activeEmojiPickerMsgId === m.id && (
                      <div className={`absolute bottom-full mb-1 z-30 ${mine ? 'right-0' : 'left-0'}`}>
                        <EmojiPicker onSelect={(emoji) => toggleReaction(m.id, emoji)} onClose={() => setActiveEmojiPickerMsgId(null)} />
                      </div>
                    )}
                  </div>

                  {!m.deleted_at && m.reactions && m.reactions.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {m.reactions.map((r) => (
                        <button
                          key={r.emoji}
                          onClick={() => toggleReaction(m.id, r.emoji)}
                          className={`flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full border backdrop-blur-md transition-all ${
                            r.users.includes(currentUserId)
                              ? 'bg-primary/40 border-primary text-white'
                              : 'bg-black/30 border-white/10 text-gray-200 hover:bg-black/50'
                          }`}
                        >
                          <span>{r.emoji}</span>
                          <span className="text-[10px] font-bold">{r.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <span className="flex items-center gap-1 text-[0.68rem] text-gray-400 mt-1 px-1">
                    {extras.pinnedIds.has(m.id) && <Pin size={11} />}
                    {extras.starredIds.has(m.id) && <Star size={11} className="text-amber-400" fill="currentColor" />}
                    {formatTime(m.created_at, lang)}
                    {mine && (m.read_at ? <CheckCheck size={13} className="text-primary" /> : <Check size={13} />)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}

        {contactIsTyping && (
          <div className="flex items-end gap-2.5 mt-3 mb-1">
            <Avatar name={contactName} role={contactRole || undefined} size={28} />
            <div className="flex flex-col items-start">
              <p className="text-[11px] font-semibold text-red-400 mb-0.5 px-1">{t('msg.37', { contactName })}</p>
              <div className="bg-black/40 backdrop-blur-md border border-white/10 p-2 rounded-2xl">
                <TypingIndicator />
              </div>
            </div>
          </div>
        )}

        {messages.length === 0 && !contactIsTyping && (
          <p className="text-gray-400 text-center py-16 text-sm">{t('msg.29')}</p>
        )}
        <div ref={bottomRef} />
      </div>

      {replyingTo && (
        <div className="px-5 py-2.5 bg-black/40 backdrop-blur-md border-t border-white/10 flex items-center justify-between z-10 text-white">
          <div className="flex items-center gap-2 border-l-2 border-primary pl-2.5 overflow-hidden">
            <Reply size={14} className="text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-400">{t('msg.38')}</p>
              <p className="text-xs text-gray-300 truncate max-w-md">{messagePreview(replyingTo.content)}</p>
            </div>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-gray-400 hover:text-white p-1">
            <X size={16} />
          </button>
        </div>
      )}

      {selectedFile && (
        <div className="px-5 py-2.5 bg-black/40 backdrop-blur-md border-t border-white/10 flex items-center justify-between z-10 text-white">
          <div className="flex items-center gap-2 text-xs text-gray-200 truncate">
            <Paperclip size={14} className="text-primary shrink-0" />
            <span className="font-medium truncate">{selectedFile.name}</span>
          </div>
          <button onClick={() => setSelectedFile(null)} className="text-gray-400 hover:text-white p-1">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Форма отправки сообщения */}
      {showPoll && <PollCreator onClose={() => setShowPoll(false)} onCreate={createPoll} />}
      <form onSubmit={sendMessage} className="flex items-end gap-2 p-4 sm:p-5 shrink-0 relative z-10 bg-black/20 backdrop-blur-xl border-t border-white/10">
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          accept={CHAT_ACCEPT}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (!chatFileType(f.name)) {
              notifyError(t('msg.file_type'))
              e.target.value = ""
              return
            }
            if (f.size > 10 * 1024 * 1024) {
              notifyError(t('msg.31'))
              e.target.value = ""
              return
            }
            setSelectedFile(f)
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-10 h-10 rounded-full flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 shrink-0 transition-colors"
          title={t('msg.32')}
        >
          <Paperclip size={18} />
        </button>
        <button
          type="button"
          onClick={() => setShowPoll(true)}
          className="-ml-2 w-10 h-10 rounded-full flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 shrink-0 transition-colors"
          title={t('poll.btn')}
          aria-label={t('poll.btn')}
        >
          <BarChart3 size={18} />
        </button>

        <ChatInput
          value={text}
          onChange={handleTextChange}
          onSend={() => void sendMessage()}
          placeholder={selectedFile ? t('msg.33') : t('msg.39')}
          className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-[20px] px-4 py-2.5 text-sm text-white placeholder-gray-400 focus:outline-none focus:border-primary transition-colors"
        />
        <button
          className="w-10 h-10 rounded-full flex items-center justify-center bg-primary text-white shrink-0 hover:bg-primary-dark transition-colors disabled:opacity-40"
          disabled={(!text.trim() && !selectedFile) || uploading}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
