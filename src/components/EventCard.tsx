'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { fmtEventDate, type EventRow } from '@/lib/events'
import EventActions from './EventActions'
import EventGallery from './EventGallery'
import { useI18n } from '@/lib/i18n/client'

// Карточка мероприятия внутри чата.
export default function EventCard({ eventId, userId }: { eventId: string; userId: string }) {
  const { t, lang } = useI18n()
  const [ev, setEv] = useState<EventRow | null | undefined>(undefined)

  useEffect(() => {
    createClient().from('events').select('*').eq('id', eventId).maybeSingle()
      .then(({ data }) => setEv((data as EventRow) ?? null))
  }, [eventId])

  if (ev === undefined) return <div className="text-sm opacity-60 py-2">{t('ev.35')}</div>
  if (ev === null) return <div className="text-sm opacity-60 py-2">{t('ev.44')}</div>
  return (
    <div className="rounded-xl overflow-hidden border w-64 sm:w-72 text-[var(--color-ink)]"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <EventGallery images={ev.images?.slice(0, 1)} emoji={ev.emoji} compact />
      <div className="p-3 space-y-2">
        <a href={`/events#event-${ev.id}`} className="font-medium leading-snug block">{ev.title}</a>
        <p className="text-xs text-gray-500">{fmtEventDate(ev.starts_at, lang)}{ev.location ? ` · ${ev.location}` : ''}</p>
        <EventActions eventId={ev.id} userId={userId} />
      </div>
    </div>
  )
}
