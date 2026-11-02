'use client'

import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'
import { useEffect, useState } from 'react'
import { Heart, Check, Send, MessageCircle, Hourglass } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import ShareEventModal from './ShareEventModal'
import EventComments from './EventComments'
import GoingList from './GoingList'
import { useI18n } from '@/lib/i18n/client'

// Лайк, «Иду» (с лимитом мест и очередью) и «Поделиться» для карточки мероприятия (лента и чат).
export default function EventActions({ eventId, userId, capacity = null, ended = false }: { eventId: string; userId: string; capacity?: number | null; ended?: boolean }) {
  const { t } = useI18n()
  const [likes, setLikes] = useState(0)
  const [going, setGoing] = useState(0)
  const [liked, setLiked] = useState(false)
  const [isGoing, setIsGoing] = useState(false)
  const [waiting, setWaiting] = useState(0) // сколько в очереди
  const [myPlace, setMyPlace] = useState(0) // моё место в очереди (0 — не в очереди)
  const [reload, setReload] = useState(0)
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
        supabase.from('event_going').select('user_id, waitlist, created_at').eq('event_id', eventId).order('created_at'),
        supabase.from('event_comments').select('id', { count: 'exact', head: true }).eq('event_id', eventId),
      ])
      if (!alive) return
      setComments(c.count || 0)
      setLikes(l.data?.length || 0)
      const rows = (g.data || []) as { user_id: string; waitlist: boolean }[]
      const queue = rows.filter((r) => r.waitlist)
      setGoing(rows.length - queue.length)
      setWaiting(queue.length)
      setMyPlace(queue.findIndex((r) => r.user_id === userId) + 1)
      setLiked(!!l.data?.some((r) => r.user_id === userId))
      setIsGoing(rows.some((r) => r.user_id === userId && !r.waitlist))
    })()
    return () => { alive = false }
  }, [eventId, userId, reload])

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
    const joined = isGoing || myPlace > 0
    if (joined) {
      const { error } = await supabase.from('event_going').delete().eq('event_id', eventId).eq('user_id', userId)
      if (error) return notifyError(dbMsg(error.message, t))
    } else {
      // база сама решит: место есть — в участники, нет — в очередь
      const { data, error } = await supabase.from('event_going').insert({ event_id: eventId, user_id: userId }).select('waitlist').single()
      if (error) return notifyError(dbMsg(error.message, t))
      notify(data?.waitlist ? 'fb.ev_waitlist' : 'fb.ev_going')
    }
    setReload((n) => n + 1)
  }

  const full = capacity !== null && going >= capacity

  const btn = 'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors'
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={toggleLike} className={btn}
          style={{ borderColor: 'var(--color-border)', color: liked ? '#DC2626' : 'inherit' }} aria-pressed={liked}>
          <Heart size={16} fill={liked ? '#DC2626' : 'none'} /> {likes}
        </button>
        {!ended && (
          <button type="button" onClick={toggleGoing} className={`${btn} ev-going`} aria-pressed={isGoing || myPlace > 0}
            style={isGoing ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }
              : myPlace ? { background: 'var(--tint-amber)', color: '#b45309', borderColor: '#f59e0b' } : { borderColor: 'var(--color-border)' }}>
            {myPlace ? <Hourglass size={16} /> : <Check size={16} />}
            {myPlace ? t('ev2.in_queue', { n: myPlace }) : !isGoing && full ? t('ev2.join_queue') : t('ev.41', { going })}
          </button>
        )}
        <button type="button" onClick={() => setShowComments((v) => !v)} className={btn} style={{ borderColor: 'var(--color-border)' }} aria-expanded={showComments}>
          <MessageCircle size={16} /> {comments}
        </button>
        <button type="button" onClick={() => setShare(true)} className={btn} style={{ borderColor: 'var(--color-border)' }}>
          <Send size={16} /> {t('ev.42')}
        </button>
      </div>
      {capacity !== null && (
        <div className="ev-seats">
          <div className="flex justify-between text-xs font-medium">
            <span style={{ color: full ? '#dc2626' : going / capacity >= 0.8 ? '#d97706' : '#16a34a' }}>
              {full ? t('ev2.seats_full') : t('ev2.seats_left', { n: capacity - going })}
            </span>
            <span className="text-gray-500">{t('ev2.seats_of', { a: going, b: capacity })}{waiting > 0 ? ` · ${t('ev2.queue_n', { n: waiting })}` : ''}</span>
          </div>
          <div className="ev-seats-bar"><span style={{ width: `${Math.min(100, (going / capacity) * 100)}%`, background: full ? '#dc2626' : going / capacity >= 0.8 ? '#f59e0b' : '#16a34a' }} /></div>
        </div>
      )}
      {going > 0 && (
        <button type="button" onClick={() => setShowGoing(true)} className="text-xs text-gray-500 underline underline-offset-2">{t('ev.43')}</button>
      )}
      {showGoing && <GoingList eventId={eventId} onClose={() => setShowGoing(false)} />}
      {showComments && <EventComments eventId={eventId} userId={userId} onCount={setComments} />}
      {share && <ShareEventModal eventId={eventId} userId={userId} onClose={() => setShare(false)} />}
    </>
  )
}
