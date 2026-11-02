'use client'

import { dbMsg } from '@/lib/dbError'
import { notifyError } from '@/lib/notify'
import { useEffect, useState } from 'react'
import { Heart, Check, Send, MessageCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import ShareEventModal from './ShareEventModal'
import EventComments from './EventComments'
import GoingList from './GoingList'
import { useI18n } from '@/lib/i18n/client'

// Лайк, «Иду» и «Поделиться» для карточки мероприятия (лента и чат).
export default function EventActions({ eventId, userId }: { eventId: string; userId: string }) {
  const { t } = useI18n()
  const [likes, setLikes] = useState(0)
  const [going, setGoing] = useState(0)
  const [liked, setLiked] = useState(false)
  const [isGoing, setIsGoing] = useState(false)
  const [share, setShare] = useState(false)
  const [comments, setComments] = useState(0)
  const [showComments, setShowComments] = useState(false)
  const [showGoing, setShowGoing] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let alive = true
    ;(async () => {
      const [l, g, c] = await Promise.all([
        supabase.from('event_likes').select('user_id').eq('event_id', eventId),
        supabase.from('event_going').select('user_id').eq('event_id', eventId),
        supabase.from('event_comments').select('id', { count: 'exact', head: true }).eq('event_id', eventId),
      ])
      if (!alive) return
      setComments(c.count || 0)
      setLikes(l.data?.length || 0)
      setGoing(g.data?.length || 0)
      setLiked(!!l.data?.some((r) => r.user_id === userId))
      setIsGoing(!!g.data?.some((r) => r.user_id === userId))
    })()
    return () => { alive = false }
  }, [eventId, userId])

  async function toggleLike() {
    const supabase = createClient()
    const next = !liked
    setLiked(next); setLikes((n) => n + (next ? 1 : -1))
    const q = next
      ? supabase.from('event_likes').insert({ event_id: eventId, user_id: userId })
      : supabase.from('event_likes').delete().eq('event_id', eventId).eq('user_id', userId)
    const { error } = await q
    if (error) { setLiked(!next); setLikes((n) => n + (next ? -1 : 1)); notifyError(dbMsg(error.message, t)) }
  }

  async function toggleGoing() {
    const supabase = createClient()
    const next = !isGoing
    setIsGoing(next); setGoing((n) => n + (next ? 1 : -1))
    const q = next
      ? supabase.from('event_going').insert({ event_id: eventId, user_id: userId })
      : supabase.from('event_going').delete().eq('event_id', eventId).eq('user_id', userId)
    const { error } = await q
    if (error) { setIsGoing(!next); setGoing((n) => n + (next ? -1 : 1)); notifyError(dbMsg(error.message, t)) }
  }

  const btn = 'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors'
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={toggleLike} className={btn}
          style={{ borderColor: 'var(--color-border)', color: liked ? '#DC2626' : 'inherit' }} aria-pressed={liked}>
          <Heart size={16} fill={liked ? '#DC2626' : 'none'} /> {likes}
        </button>
        <button type="button" onClick={toggleGoing} className={btn} aria-pressed={isGoing}
          style={isGoing ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border)' }}>
          <Check size={16} /> {t('ev.41', { going })}
        </button>
        <button type="button" onClick={() => setShowComments((v) => !v)} className={btn} style={{ borderColor: 'var(--color-border)' }} aria-expanded={showComments}>
          <MessageCircle size={16} /> {comments}
        </button>
        <button type="button" onClick={() => setShare(true)} className={btn} style={{ borderColor: 'var(--color-border)' }}>
          <Send size={16} /> {t('ev.42')}
        </button>
      </div>
      {going > 0 && (
        <button type="button" onClick={() => setShowGoing(true)} className="text-xs text-gray-500 underline underline-offset-2">{t('ev.43')}</button>
      )}
      {showGoing && <GoingList eventId={eventId} onClose={() => setShowGoing(false)} />}
      {showComments && <EventComments eventId={eventId} userId={userId} onCount={setComments} />}
      {share && <ShareEventModal eventId={eventId} userId={userId} onClose={() => setShare(false)} />}
    </>
  )
}
