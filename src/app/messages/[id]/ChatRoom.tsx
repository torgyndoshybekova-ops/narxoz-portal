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
import { privateChannel } from '@/lib/privateChannel'
import { Send, Trash2, CheckCheck, ChevronRight, Users, Paperclip, Reply, X, FileText, Download, ArrowLeft, Star, Pin, Forward, Check, MoreHorizontal, Ban, BarChart3 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { useChatExtras, PinnedBar, SelectBar, ForwardDialog, InfoDialog, StarredDialog, type FwdMsg } from '@/components/chat/ChatExtras'
import Avatar from '@/components/Avatar'
import GroupInfoPanel from '@/components/GroupInfoPanel'
import TypingIndicator from '@/components/TypingIndicator'
import EmojiPicker from '@/components/EmojiPicker'
import MessageSheet, { useLongPress } from '@/components/MessageSheet'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import type { Lang, TFn } from '@/lib/i18n/dict'
import { fmtHM, fmtDayMonth } from '@/lib/i18n/units'

type Reaction = {
  emoji: string
  count: number
  users: string[]
}

type Message = {
  id: string
  content: string
  sender_id: string
  created_at: string
  profiles?: { full_name: string | null } | null
  reply_to_id?: string | null
  reply_to?: { id: string; content: string; sender_name?: string } | null
  file_url?: string | null
  file_type?: string | null
  file_name?: string | null
  reactions?: Reaction[]
  pending?: boolean
  deleted_at?: string | null
  forwarded?: boolean
}

type Member = { 
  id: string
  full_name: string | null
  email: string
  role: string
  avatar_url: string | null 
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

export default function ChatRoom({
  channelId,
  channelName,
  channelType,
  channelDescription,
  isCreator,
  admins,
  canManage,
  creatorId,
  members,
  currentUserId,
  initialMessages,
  canPin = false,
}: {
  channelId: string
  channelName: string
  channelType?: string
  channelDescription?: string | null
  isCreator?: boolean
  admins?: string[]
  canManage?: boolean
  creatorId?: string | null
  members?: Member[]
  currentUserId: string
  initialMessages: Message[]
  canPin?: boolean
}) {
  const { t, lang } = useI18n()
  const supabase = createClient()
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [text, setText] = useState('')
  const [showInfo, setShowInfo] = useState(false)

  const [replyingTo, setReplyingTo] = useState<Message | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [activeEmojiPickerMsgId, setActiveEmojiPickerMsgId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ msg: Message; rect: DOMRect } | null>(null)
  // как в WhatsApp: выбор нескольких, пересылка, «Данные», избранное, закрепы
  const [selected, setSelected] = useState<string[] | null>(null)
  const [forwardMsgs, setForwardMsgs] = useState<FwdMsg[] | null>(null)
  const [infoMsg, setInfoMsg] = useState<Message | null>(null)
  const [showStarred, setShowStarred] = useState(false)
  const [showPoll, setShowPoll] = useState(false)
  const press = useLongPress<Message>((msg, rect) => {
    if (!msg.id.startsWith('temp-') && !selected) setSheet({ msg, rect })
  })
  const convo = useMemo(() => ({ kind: 'channel' as const, me: currentUserId, channelId }), [currentUserId, channelId])
  const extras = useChatExtras(supabase, convo)
  const toggleSelect = (id: string) => setSelected((s) => (s ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : s))
  const selectedMsgs = selected ? messages.filter((m) => selected.includes(m.id)) : []
  const toFwd = (list: Message[]): FwdMsg[] => list.map((m) => ({ content: m.content, file_url: m.file_url, file_type: m.file_type, file_name: m.file_name }))
  async function deleteSelected() {
    if (!selectedMsgs.length || !window.confirm(t('chat.del_many', { n: selectedMsgs.length }))) return
    const ids = selectedMsgs.map((m) => m.id)
    // как в WhatsApp: вместо исчезновения — заглушка «Вы удалили это сообщение»
    const mine = selectedMsgs.filter((m) => m.sender_id === currentUserId && !m.deleted_at).map((m) => m.id)
    const res = await Promise.all(mine.map((id) => supabase.rpc('message_soft_delete', { p_kind: 'group', p_id: id })))
    const failed = res.find((r) => r.error)
    if (failed?.error) return notifyError(t('msg.19') + dbMsg(failed.error.message, t))
    const at = new Date().toISOString()
    setMessages((prev) => prev.map((m) => (mine.includes(m.id) ? { ...m, deleted_at: at, content: '', file_url: null, file_type: null, file_name: null, reactions: [] } : m)))
    setSelected(null)
  }
  
  const [typingUser, setTypingUser] = useState<string | null>(null)
  const [myFullName, setMyFullName] = useState<string>('')
  const [, setIsSubscribed] = useState(false)

  const bottomRef = useRef<HTMLDivElement>(null)
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const lastTypingSentRef = useRef<number>(0)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const typingRef = useRef<ReturnType<typeof privateChannel> | null>(null)
  const typingReady = useRef(false)

  const isCustom = channelType === 'custom'

  useEffect(() => {
    supabase
      .from('profiles')
      .select('full_name')
      .eq('id', currentUserId)
      .single()
      .then(({ data }) => {
        if (data?.full_name) setMyFullName(data.full_name)
      })
  }, [currentUserId, supabase])

  // id сообщений держим в ref: иначе функция зависела бы от всего списка, и подписка
  // на новые сообщения (она использует fetchReactions) пересоздавалась бы при каждом сообщении
  const msgIdsRef = useRef<string[]>([])
  useEffect(() => {
    msgIdsRef.current = messages.map((m) => m.id).filter((id) => !id.startsWith('temp-'))
  }, [messages])

  const fetchReactions = useCallback(async () => {
    const msgIds = msgIdsRef.current
    if (msgIds.length === 0) return

    const { data } = await supabase
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', msgIds)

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
    if (messages.length === 0) return
    const id = requestAnimationFrame(() => { void fetchReactions() })
    return () => cancelAnimationFrame(id)
  }, [messages.length, fetchReactions])

  const markAsRead = useCallback(async () => {
    await supabase.from('channel_reads').upsert(
      { channel_id: channelId, user_id: currentUserId, last_read_at: new Date().toISOString() },
      { onConflict: 'channel_id,user_id' }
    )
  }, [channelId, currentUserId, supabase])

  useEffect(() => {
    markAsRead()

    const channel = supabase.channel(`group-${channelId}`, {
      config: { broadcast: { self: false } },
    })

    channelRef.current = channel

    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` },
        async (payload) => {
          const newMsg = payload.new as Message
          // свои обычные сообщения уже показаны сразу; пересланные сюда же — приходят только отсюда
          if (newMsg.sender_id === currentUserId && !newMsg.forwarded) return

          const { data: fullMsg } = await supabase
            .from('messages')
            .select('*, profiles(full_name)')
            .eq('id', newMsg.id)
            .single()

          if (!fullMsg) return

          setMessages((prev) => {
            if (prev.some((m) => m.id === fullMsg.id)) return prev
            return [...prev, fullMsg]
          })
          markAsRead()
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          const m = payload.new as Message
          setMessages((prev) => prev.map((old) => (old.id === m.id ? { ...old, ...m, profiles: old.profiles, reactions: m.deleted_at ? [] : old.reactions } : old)))
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old.id))
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () => {
        fetchReactions()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setIsSubscribed(true)
        }
      })

    return () => {
      supabase.removeChannel(channel)
      channelRef.current = null
      setIsSubscribed(false)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
  }, [channelId, currentUserId, fetchReactions, markAsRead, supabase])

  // «печатает…» — отдельный закрытый канал: слушать и писать могут только участники чата (правила в realtime.messages)
  useEffect(() => {
    typingReady.current = false
    const h = privateChannel(supabase, `typing-group:${channelId}`, { broadcast: { self: false } }, (c) =>
      c.on('broadcast', { event: 'typing' }, (payload) => {
        const data = payload.payload
        if (data?.userId && data.userId !== currentUserId) {
          setTypingUser(String(data.userName || t('msg.13')).slice(0, 60))
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
          typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 3000)
        }
      }),
      () => { typingReady.current = true },
    )
    typingRef.current = h
    return () => {
      h.remove()
      typingRef.current = null
      typingReady.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, currentUserId, supabase])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, typingUser])

  function handleInputChange(value: string) {
    setText(value)

    const now = Date.now()
    if (now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now

      const tc = typingReady.current ? typingRef.current?.get() : null
      if (tc) {
        tc.send({
          type: 'broadcast',
          event: 'typing',
          payload: { 
            userId: currentUserId, 
            userName: myFullName || t('msg.14') 
          },
        })
      }
    }
  }

  async function toggleReaction(messageId: string, emoji: string) {
    setActiveEmojiPickerMsgId(null)
    const targetMsg = messages.find((m) => m.id === messageId)
    if (!targetMsg) return

    const existingReaction = targetMsg.reactions?.find((r) => r.emoji === emoji && r.users.includes(currentUserId))

    // Оптимистичное обновление UI (сразу показывает реакцию)
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m

        const prevReactions = m.reactions || []
        let updatedReactions: Reaction[]

        if (existingReaction) {
          updatedReactions = prevReactions
            .map((r) => {
              if (r.emoji !== emoji) return r
              const newUsers = r.users.filter((u) => u !== currentUserId)
              return { ...r, count: newUsers.length, users: newUsers }
            })
            .filter((r) => r.count > 0)
        } else {
          // одна реакция от человека: прежнюю мою убираем
          const prevReactionsMine = prevReactions
            .map((r) => (r.users.includes(currentUserId) ? { ...r, count: r.count - 1, users: r.users.filter((u) => u !== currentUserId) } : r))
            .filter((r) => r.count > 0)
          const matchEmoji = prevReactionsMine.find((r) => r.emoji === emoji)
          if (matchEmoji) {
            updatedReactions = prevReactionsMine.map((r) => {
              if (r.emoji !== emoji) return r
              return { ...r, count: r.count + 1, users: [...r.users, currentUserId] }
            })
          } else {
            updatedReactions = [...prevReactionsMine, { emoji, count: 1, users: [currentUserId] }]
          }
        }

        return { ...m, reactions: updatedReactions }
      })
    )

    // Запрос к БД
    if (existingReaction) {
      const { error } = await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', currentUserId)
        .eq('emoji', emoji)

      if (error) fetchReactions()
    } else {
      const { error } = await supabase.from('message_reactions').insert({
        message_id: messageId,
        user_id: currentUserId,
        emoji,
      })

      if (error) fetchReactions()
    }
  }

  async function uploadSelectedFile(): Promise<{ url: string; type: string; name: string } | null> {
    if (!selectedFile) return null
    setUploading(true)

    try {
      const kind = chatFileType(selectedFile.name)
      if (!kind) throw new Error(t('msg.file_type'))
      const ext = kind.ext
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const filePath = `group-${channelId}/${fileName}`

      const { error } = await supabase.storage.from('chat-attachments').upload(filePath, selectedFile, { contentType: kind.mime })
      if (error) throw error

      const { data: publicUrlData } = supabase.storage.from('chat-attachments').getPublicUrl(filePath)

      return {
        url: publicUrlData.publicUrl,
        type: kind.image ? 'image' : 'file',
        name: selectedFile.name,
      }
    } catch (err) {
      notifyError(t('msg.15') + dbMsg(err instanceof Error ? err.message : String(err), t))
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

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`

    const pendingMsg: Message = {
      id: tempId,
      content,
      sender_id: currentUserId,
      created_at: new Date().toISOString(),
      profiles: { full_name: myFullName || null },
      reply_to_id: replyTarget?.id || null,
      reply_to: replyTarget
        ? { id: replyTarget.id, content: replyTarget.content, sender_name: replyTarget.profiles?.full_name || t('msg.16') }
        : null,
      file_url: fileData?.url || null,
      file_type: fileData?.type || null,
      file_name: fileData?.name || null,
      pending: true,
    }

    setMessages((prev) => [...prev, pendingMsg])

    const { data: insertedMsg, error } = await supabase
      .from('messages')
      .insert({
        channel_id: channelId,
        sender_id: currentUserId,
        content,
        reply_to_id: replyTarget?.id || null,
        file_url: fileData?.url || null,
        file_type: fileData?.type || null,
        file_name: fileData?.name || null,
      })
      .select('*, profiles(full_name)')
      .single()

    if (error || !insertedMsg) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      notifyError(t('msg.17') + (dbMsg(error?.message, t) || t('msg.18')))
      return false
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === tempId ? { ...insertedMsg, pending: false } : m))
    )
    return true
  }

  // опрос: сначала строка polls (права проверяет база), потом обычное сообщение с токеном
  async function createPoll(question: string, options: string[], multi: boolean) {
    const { data, error } = await supabase.from('polls')
      .insert({ channel_id: channelId, created_by: currentUserId, question, options, multi }).select('id').single()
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
    const { error } = await supabase.rpc('message_soft_delete', { p_kind: 'group', p_id: id })
    if (error) {
      if (before) setMessages((prev) => prev.map((m) => (m.id === id ? before : m)))
      notifyError(t('msg.19') + dbMsg(error.message, t))
    }
  }


  return (
    <div className="h-[calc(100dvh-3.5rem)] lg:h-dvh w-full flex flex-col max-w-2xl mx-auto relative overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)]">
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
        onPin={canPin ? () => {
          if (sheet) void extras.togglePin(sheet.msg.id)
          setSheet(null)
        } : undefined}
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
      /* Header */
      <div className="p-3 sm:p-5 pb-3 shrink-0 flex items-center justify-between gap-2 relative z-10 bg-[var(--color-bg)]/85 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/messages" className="p-2 -ml-2 text-gray-400 hover:text-[var(--color-text)]" aria-label={t('msg.20')}>
            <ArrowLeft size={20} />
          </Link>
          <button
            onClick={() => isCustom && setShowInfo(true)}
            disabled={!isCustom}
            className="text-left min-w-0 focus:outline-none"
          >
            <h1 className="font-display text-base sm:text-xl font-bold truncate leading-tight text-[var(--color-text)]">{channelName}</h1>
            {isCustom && members && (
              <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                <Users size={12} />
                {members.length} {members.length === 1 ? t('msg.21') : t('msg.22')}
              </p>
            )}
          </button>
        </div>
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={() => setShowStarred(true)} className="p-2 text-gray-400 hover:text-[var(--color-text)]" title={t('chat.starred')} aria-label={t('chat.starred')}>
            <Star size={18} />
          </button>
          {isCustom && (
            <button onClick={() => setShowInfo(true)} className="p-2 text-gray-400 hover:text-[var(--color-text)] shrink-0">
              <ChevronRight size={20} />
            </button>
          )}
        </div>
      </div>
      )}

      <PinnedBar pins={extras.pins} canUnpin={canPin} onUnpin={(id) => void extras.unpin(id)} />

      {showInfo && isCustom && (
        <GroupInfoPanel
          channelId={channelId}
          channelName={channelName}
          description={channelDescription || null}
          isCreator={!!isCreator}
          admins={admins || []}
          canManage={!!canManage}
          currentUserId={currentUserId}
          creatorId={creatorId ?? null}
          members={members || []}
          onClose={() => setShowInfo(false)}
        />
      )}

      {/* Message List */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-1 relative z-10">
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
                <div className="flex items-center justify-center my-4">
                  <span className="text-[11px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 bg-[var(--color-surface)] border border-[var(--color-border)] px-3 py-1 rounded-full shadow-sm">
                    {formatDateLabel(m.created_at, t, lang)}
                  </span>
                </div>
              )}

              <div
                className={`group flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${isGroupStart ? 'mt-3' : 'mt-0.5'} ${selected ? 'cursor-pointer rounded-xl' : ''}`}
                style={selected?.includes(m.id) ? { background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)' } : undefined}
                onClickCapture={selected ? (e) => { e.preventDefault(); e.stopPropagation(); if (!m.id.startsWith('temp-')) toggleSelect(m.id) } : undefined}
              >
                {selected && (
                  <span className="mb-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2" style={selected.includes(m.id) ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border)' }}>
                    {selected.includes(m.id) && <Check size={12} strokeWidth={3} />}
                  </span>
                )}
                {!mine && (isGroupStart ? <Avatar name={m.profiles?.full_name || '?'} size={28} /> : <div className="w-7 shrink-0" />)}

                <div className={`max-w-[82%] sm:max-w-[75%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  {!mine && isGroupStart && (
                    <p className="text-[11px] font-semibold text-red-500 mb-0.5 px-1">{m.profiles?.full_name || t('msg.16')}</p>
                  )}

                  <div className={`flex items-center gap-1.5 relative ${mine ? 'flex-row-reverse' : ''}`}>
                    {m.deleted_at ? (
                      // удалённое сообщение — как в WhatsApp
                      <div className={`flex items-center gap-1.5 rounded-[18px] border px-4 py-2.5 text-sm italic border-[var(--color-border)] bg-[var(--color-surface)] text-gray-500 ${mine ? 'rounded-br-[4px]' : 'rounded-bl-[4px]'}`}>
                        <Ban size={14} className="shrink-0 opacity-70" />
                        {mine ? t('chat.del_you') : t('chat.del_other')}
                      </div>
                    ) : (
                    <div
                      {...press.bind(m)}
                      className="msg-press px-3.5 py-2.5 text-sm relative break-words"
                      style={{
                        opacity: m.pending ? 0.6 : 1,
                        ...(mine
                          ? { background: 'var(--color-primary)', color: '#ffffff', borderRadius: '16px 16px 4px 16px' }
                          : { background: 'var(--color-surface)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: '16px 16px 16px 4px' }),
                      }}
                    >
                      {m.forwarded && (
                        <p className="mb-1 flex items-center gap-1 text-[11px] italic opacity-75"><Forward size={12} /> {t('chat.forwarded')}</p>
                      )}
                      {(replyTargetMsg || m.reply_to) && (
                        <div className={`mb-1.5 pl-2 border-l-2 text-xs rounded py-0.5 ${mine ? 'border-white/80 bg-black/15 text-white' : 'border-primary bg-red-500/10 text-[var(--color-text)]'}`}>
                          <p className="font-semibold text-[10px] opacity-80">
                            {replyTargetMsg?.profiles?.full_name || m.reply_to?.sender_name || t('msg.16')}
                          </p>
                          <p className="truncate max-w-[180px] text-[11px] opacity-90">
                            {messagePreview(replyTargetMsg?.content || m.reply_to?.content) || t('msg.23')}
                          </p>
                        </div>
                      )}

                      {m.file_url && (
                        <SignedFile url={m.file_url} download={m.file_type === 'image' ? undefined : m.file_name || 'file'}>{(src) => (
                        <div className="mb-2">
                          {m.file_type === 'image' ? (
                            <a href={src} target="_blank" rel="noreferrer">
                              <img src={src} alt={t('msg.24')} className="max-w-[200px] max-h-[200px] rounded-lg object-cover" />
                            </a>
                          ) : (
                            <a href={src} target="_blank" rel="noreferrer" className={`flex items-center gap-2 p-2 rounded text-xs font-medium ${mine ? 'bg-black/20 text-white' : 'bg-black/5 dark:bg-white/10 text-[var(--color-text)]'}`}>
                              <FileText size={16} />
                              <span className="truncate max-w-[130px]">{m.file_name || t('msg.25')}</span>
                              <Download size={14} className="ml-auto shrink-0" />
                            </a>
                          )}
                        </div>
                        )}</SignedFile>
                      )}

                      {(() => {
                        const poll = parsePollMessage(m.content)
                        if (poll) return <PollCard pollId={poll.id} mine={mine} currentUserId={currentUserId} />
                        const ev = parseEventMessage(m.content)
                        return ev ? (
                          <div className="pb-4"><EventCard eventId={ev.id} userId={currentUserId} /></div>
                        ) : (
                          m.content && <span className="pr-14 inline-block whitespace-pre-wrap leading-snug">{m.content}</span>
                        )
                      })()}

                      <span className={`absolute bottom-1 right-2 flex items-center gap-0.5 text-[10px] select-none ${mine ? 'text-white/80' : 'text-gray-400'}`}>
                        {extras.pinnedIds.has(m.id) && <Pin size={10} />}
                        {extras.starredIds.has(m.id) && <Star size={10} className={mine ? 'text-white' : 'text-amber-500'} fill="currentColor" />}
                        {formatTime(m.created_at, lang)}
                        {mine && <CheckCheck size={12} className="text-white/80" />}
                      </span>
                    </div>
                    )}

                    <div className={`${m.deleted_at ? 'hidden' : ''} opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden transition-opacity flex items-center gap-0.5 shrink-0`}>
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
                      <button onClick={() => setReplyingTo(m)} className="p-1.5 text-gray-400 hover:text-[var(--color-text)]" title={t('adm.80')}>
                        <Reply size={14} />
                      </button>
                      <button onClick={() => setActiveEmojiPickerMsgId(activeEmojiPickerMsgId === m.id ? null : m.id)} className="p-1.5 text-gray-400 hover:text-[var(--color-text)] text-xs" title={t('msg.26')}>
                        😊
                      </button>
                      {mine && !m.pending && (
                        <button onClick={() => deleteMessage(m.id)} className="p-1.5 text-gray-400 hover:text-red-500" title={t('msg.27')}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {activeEmojiPickerMsgId === m.id && (
                      <div className={`absolute bottom-full mb-1 z-20 ${mine ? 'right-0' : 'left-0'}`}>
                        <EmojiPicker onSelect={(emoji) => toggleReaction(m.id, emoji)} onClose={() => setActiveEmojiPickerMsgId(null)} />
                      </div>
                    )}
                  </div>

                  {m.reactions && m.reactions.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {m.reactions.map((r) => (
                        <button
                          key={r.emoji}
                          onClick={() => toggleReaction(m.id, r.emoji)}
                          className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border transition-all ${
                            r.users.includes(currentUserId)
                              ? 'bg-red-500/20 border-red-500 text-red-500 font-semibold'
                              : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text)]'
                          }`}
                        >
                          <span>{r.emoji}</span>
                          <span className="text-[10px] font-semibold">{r.count}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}

        {typingUser && (
          <div className="flex items-end gap-2 mt-3 mb-1">
            <Avatar name={typingUser} size={28} />
            <div className="flex flex-col items-start">
              <p className="text-[11px] font-semibold text-red-500 mb-0.5 px-1">{t('msg.28', { typingUser })}</p>
              <TypingIndicator />
            </div>
          </div>
        )}

        {messages.length === 0 && !typingUser && (
          <p className="text-gray-400 text-center py-12 text-sm">{t('msg.29')}</p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply Bar */}
      {replyingTo && (
        <div className="px-4 py-2 bg-[var(--color-surface)] text-[var(--color-text)] border-t border-[var(--color-border)] flex items-center justify-between z-10 shrink-0">
          <div className="flex items-center gap-2 border-l-2 border-primary pl-2 overflow-hidden">
            <Reply size={14} className="text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-500">{t('msg.reply_to', { name: replyingTo.profiles?.full_name || t('msg.30') })}</p>
              <p className="text-xs opacity-80 truncate max-w-xs sm:max-w-md">{messagePreview(replyingTo.content)}</p>
            </div>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-gray-400 hover:text-[var(--color-text)] p-1">
            <X size={16} />
          </button>
        </div>
      )}

      {/* File Bar */}
      {selectedFile && (
        <div className="px-4 py-2 bg-[var(--color-surface)] text-[var(--color-text)] border-t border-[var(--color-border)] flex items-center justify-between z-10 shrink-0">
          <div className="flex items-center gap-2 text-xs truncate">
            <Paperclip size={14} className="text-red-500 shrink-0" />
            <span className="font-medium truncate">{selectedFile.name}</span>
          </div>
          <button onClick={() => setSelectedFile(null)} className="text-gray-400 hover:text-[var(--color-text)] p-1">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Input Form */}
      {showPoll && <PollCreator onClose={() => setShowPoll(false)} onCreate={createPoll} />}
      <form onSubmit={sendMessage} className="flex items-end gap-2 p-3 sm:p-4 shrink-0 relative z-10 bg-[var(--color-bg)]/90 backdrop-blur-md border-t border-[var(--color-border)]">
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
          className="w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-[var(--color-text)] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 transition-colors"
          title={t('msg.32')}
        >
          <Paperclip size={18} />
        </button>
        <button
          type="button"
          onClick={() => setShowPoll(true)}
          className="-ml-2 w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-[var(--color-text)] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 transition-colors"
          title={t('poll.btn')}
          aria-label={t('poll.btn')}
        >
          <BarChart3 size={18} />
        </button>

        <ChatInput
          value={text}
          onChange={handleInputChange}
          onSend={() => void sendMessage()}
          placeholder={selectedFile ? t('msg.33') : t('msg.34')}
          className="flex-1 min-w-0 border rounded-[20px] px-4 py-2.5 text-base sm:text-sm bg-[var(--color-surface)] text-[var(--color-text)] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary"
          style={{ borderColor: 'var(--color-border)' }}
        />
        <button
          type="submit"
          className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0 active:scale-95 transition-transform disabled:opacity-40"
          style={{ background: 'var(--color-primary)' }}
          disabled={(!text.trim() && !selectedFile) || uploading}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
