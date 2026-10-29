import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import EventActions from '@/components/EventActions'
import EventCreateForm from '@/components/EventCreateForm'
import { fmtEventDate, type EventRow } from '@/lib/events'

function authorName(e: EventRow) {
  const p = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles
  return p?.full_name || 'Организатор'
}

export default async function EventsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*, profiles(full_name)').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const { data } = await supabase.from('events').select('*').order('starts_at', { ascending: true })
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const events = (data || []) as EventRow[]
  const upcoming = events.filter((e) => new Date(e.starts_at).getTime() >= now - 3600_000)
  const past = events.filter((e) => !upcoming.includes(e)).reverse()
  const canCreate = profile.role === 'admin' || profile.role === 'teacher'

  const card = (e: EventRow, faded = false) => (
    <article key={e.id} className="rounded-2xl overflow-hidden border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', opacity: faded ? 0.7 : 1 }}>
      <div className="flex items-center gap-2 px-4 py-3">
        <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
          {(authorName(e) || '?').slice(0, 1).toUpperCase()}
        </div>
        <span className="text-sm font-medium">{authorName(e)}</span>
      </div>
      <div className="h-36 flex items-center justify-center text-6xl" style={{ background: 'linear-gradient(135deg,#C8323B,#7a1020)' }}>{e.emoji}</div>
      <div className="p-4 space-y-2">
        <h2 className="font-display text-lg font-bold">{e.title}</h2>
        <p className="text-sm text-gray-500">{fmtEventDate(e.starts_at)}{e.location ? ` · ${e.location}` : ''}</p>
        {e.description && <p className="text-sm whitespace-pre-wrap">{e.description}</p>}
        <EventActions eventId={e.id} userId={user.id} />
      </div>
    </article>
  )

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-xl px-4 py-5 sm:py-8 space-y-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Мероприятия</h1>
          <p className="text-gray-500 mt-1 text-sm">Ставьте «Иду» и делитесь с группой прямо в чат.</p>
        </div>
        {canCreate && <EventCreateForm userId={user.id} />}
        {upcoming.length === 0 && <p className="text-sm text-gray-400 text-center py-8">Пока нет предстоящих мероприятий</p>}
        {upcoming.map((e) => card(e))}
        {past.length > 0 && <h2 className="text-sm font-medium text-gray-500 pt-2">Прошедшие</h2>}
        {past.map((e) => card(e, true))}
      </div>
    </AppShell>
  )
}
