'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { fmtEventDate, type EventRow } from '@/lib/events'
import EventActions from './EventActions'

// Карточка мероприятия внутри чата.
export default function EventCard({ eventId, userId }: { eventId: string; userId: string }) {
  const [ev, setEv] = useState<EventRow | null | undefined>(undefined)

  useEffect(() => {
    createClient().from('events').select('*').eq('id', eventId).maybeSingle()
      .then(({ data }) => setEv((data as EventRow) ?? null))
  }, [eventId])

  if (ev === undefined) return <div className="text-sm opacity-60 py-2">Загрузка...</div>
  if (ev === null) return <div className="text-sm opacity-60 py-2">Мероприятие удалено</div>
  return (
    <div className="rounded-xl overflow-hidden border w-64 sm:w-72 text-[var(--color-ink)]"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="h-20 flex items-center justify-center text-4xl" style={{ background: 'linear-gradient(135deg,#C8323B,#7a1020)' }}>{ev.emoji}</div>
      <div className="p-3 space-y-2">
        <a href="/events" className="font-medium leading-snug block">{ev.title}</a>
        <p className="text-xs text-gray-500">{fmtEventDate(ev.starts_at)}{ev.location ? ` · ${ev.location}` : ''}</p>
        <EventActions eventId={ev.id} userId={userId} />
      </div>
    </div>
  )
}
