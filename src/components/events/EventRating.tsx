'use client'

import { useState } from 'react'
import { Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'

// Оценка после мероприятия: звёзды и короткий отзыв (видят автор и воспитательная работа).
export default function EventRating({ eventId, userId, initial }: { eventId: string; userId: string; initial: { stars: number; comment: string | null } | null }) {
  const { t } = useI18n()
  const [stars, setStars] = useState(initial?.stars ?? 0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState(initial?.comment ?? '')
  const [saved, setSaved] = useState(!!initial)
  const [busy, setBusy] = useState(false)

  async function save(n = stars) {
    if (!n) return
    setBusy(true)
    const { error } = await createClient().from('event_ratings')
      .upsert({ event_id: eventId, user_id: userId, stars: n, comment: comment.trim() || null }, { onConflict: 'event_id,user_id' })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setSaved(true)
    notify('fb.ev_rated')
  }

  const shown = hover || stars
  return (
    <div className="ev-rate rounded-xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
      <p className="text-sm font-medium">{saved ? t('ev2.rate_thanks') : t('ev2.rate_q')}</p>
      <div className="mt-1.5 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={busy} aria-label={t('ev2.stars_n', { n })}
            onMouseEnter={() => setHover(n)} onClick={() => { setStars(n); void save(n) }}
            className={`ev-star ${n <= shown ? 'is-on' : ''}`} style={{ ['--d' as string]: `${n * 40}ms` }}>
            <Star size={26} fill={n <= shown ? '#f59e0b' : 'none'} stroke={n <= shown ? '#f59e0b' : 'currentColor'} />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <div className="mt-2 flex gap-2">
          <input value={comment} onChange={(e) => { setComment(e.target.value); setSaved(false) }} maxLength={500} placeholder={t('ev2.rate_ph')}
            className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
          {!saved && <button type="button" onClick={() => save()} disabled={busy} className="rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('ev2.rate_send')}</button>}
        </div>
      )}
    </div>
  )
}
