import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import EventActions from '@/components/EventActions'
import CheckinPanel from '@/components/CheckinPanel'
import StudentCheckin from '@/components/StudentCheckin'
import EventGallery from '@/components/EventGallery'
import PinButton from '@/components/PinButton'
import { Pin, Star } from 'lucide-react'
import EventCreateForm, { type PostableCommunity } from '@/components/EventCreateForm'
import { FollowButton, CommunityCreateForm, EditorsManager } from '@/components/CommunityComponents'
import { fmtEventDate, type EventRow } from '@/lib/events'
import { getI18n } from '@/lib/i18n/server'

type Community = { id: string; name: string; description: string | null; emoji: string; color: string; created_by: string }
type Person = { id: string; full_name: string | null; email: string | null }

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null)
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string }> }) {
  const { t, lang } = await getI18n()
  const { tab, c: communityParam } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const isStaff = profile.role === 'admin' || profile.role === 'teacher' || profile.role === 'educator'
  const isMod = profile.role === 'admin' || profile.role === 'educator'
  const isStudent = profile.role === 'student'
  const inCommunities = tab === 'communities'

  const [{ data: commData }, { data: followData }, { data: editorData }] = await Promise.all([
    supabase.from('communities').select('*').order('name'),
    supabase.from('community_follows').select('community_id, user_id'),
    supabase.from('community_editors').select('community_id, user_id'),
  ])
  const communities = (commData || []) as Community[]
  const followers = (followData || []) as { community_id: string; user_id: string }[]
  const editorLinks = (editorData || []) as { community_id: string; user_id: string }[]

  const postable: PostableCommunity[] = communities
    .filter((c) => isMod || c.created_by === user.id || editorLinks.some((e) => e.community_id === c.id && e.user_id === user.id))
    .map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }))

  const activeCommunity = inCommunities && communityParam ? communities.find((c) => c.id === communityParam) : undefined

  let q = supabase.from('events').select('*, profiles!events_created_by_fkey(full_name), communities!events_community_id_fkey(id, name, emoji, color)').order('starts_at', { ascending: true })
  if (activeCommunity) q = q.eq('community_id', activeCommunity.id)
  const { data, error: eventsError } = await q
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const events = (data || []) as EventRow[]
  // студент: на каких мероприятиях уже отмечен
  const { data: myChecks } = isStudent ? await supabase.from('event_checkins').select('event_id').eq('user_id', user.id) : { data: [] }
  const checked = new Set(((myChecks || []) as { event_id: string }[]).map((c) => c.event_id))
  const upcoming = events
    .filter((e) => new Date(e.starts_at).getTime() >= now - 3600_000)
    // закреплённые сверху (новее закреплённые выше), остальные по дате
    .sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      if (a.pinned && b.pinned) return (b.pinned_at ?? '').localeCompare(a.pinned_at ?? '')
      return a.starts_at.localeCompare(b.starts_at)
    })
  const past = events.filter((e) => !upcoming.includes(e)).reverse()

  const card = (e: EventRow, faded = false) => {
    const comm = one(e.communities)
    const author = one(e.profiles)?.full_name || t('ev.1')
    const headName = comm ? comm.name : author
    const headBg = comm ? comm.color : 'var(--color-primary)'
    const headMark = comm ? comm.emoji : headName.slice(0, 1).toUpperCase()
    const owner = communities.find((c) => c.id === e.community_id)?.created_by
    const canPin = !faded && (isMod || e.created_by === user.id || owner === user.id)
    const pts = (e as EventRow & { points?: number }).points ?? 0
    const canCheckin = isMod || (profile.role === 'teacher' && e.created_by === user.id)
    const nearNow = Math.abs(new Date(e.starts_at).getTime() - now) < 12 * 3600_000
    return (
      <article key={e.id} id={`event-${e.id}`} className="scroll-mt-20 rounded-2xl overflow-hidden border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', opacity: faded ? 0.7 : 1 }}>
        <div className="flex items-center gap-2 px-4 py-3">
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium text-white" style={{ background: headBg }}>{headMark}</div>
          <div className="min-w-0">
            <p className="text-sm font-medium leading-tight truncate">{headName}</p>
            {comm && <p className="text-xs text-gray-500 leading-tight truncate">{t('ev.2', { author })}</p>}
          </div>
          {e.pinned && !canPin && <Pin size={14} className="ml-auto shrink-0" style={{ color: 'var(--color-primary)' }} aria-label={t('ev.3')} />}
          {canPin && <PinButton eventId={e.id} pinned={!!e.pinned} />}
        </div>
        <EventGallery images={e.images} emoji={e.emoji} color={comm?.color} />
        <div className="p-4 space-y-2">
          <h2 className="font-display text-lg font-bold">{e.title}</h2>
          <p className="text-sm text-gray-500">{fmtEventDate(e.starts_at, lang)}{e.location ? ` · ${e.location}` : ''}{pts > 0 && <span className="ml-2 inline-flex items-center gap-0.5 font-medium" style={{ color: '#d97706' }}><Star size={13} /> {t('edu.ev_points', { n: pts })}</span>}</p>
          {e.description && <p className="text-sm whitespace-pre-wrap">{e.description}</p>}
          <EventActions eventId={e.id} userId={user.id} />
          {canCheckin && <CheckinPanel eventId={e.id} initialPoints={pts} title={e.title} />}
          {isStudent && <StudentCheckin eventId={e.id} checked={checked.has(e.id)} points={pts} canEnter={nearNow} />}
        </div>
      </article>
    )
  }

  const tabLink = (href: string, label: string, active: boolean) => (
    <Link href={href} className="px-4 py-1.5 rounded-full text-sm font-medium"
      style={active ? { background: 'var(--color-primary)', color: '#fff' } : { border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>{label}</Link>
  )

  let editors: Person[] = []
  if (activeCommunity) {
    const ids = editorLinks.filter((e) => e.community_id === activeCommunity.id).map((e) => e.user_id)
    if (ids.length) {
      const { data: ppl } = await supabase.from('profiles').select('id, full_name, email').in('id', ids)
      editors = (ppl || []) as Person[]
    }
  }
  const canManage = activeCommunity && (isMod || activeCommunity.created_by === user.id)
  const canPostHere = activeCommunity && postable.some((p) => p.id === activeCommunity.id)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-xl px-4 py-5 sm:py-8 space-y-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('ev.4')}</h1>
          <p className="text-gray-500 mt-1 text-sm">{t('ev.5')}</p>
        </div>

        {eventsError && (
          <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{t('ev.6', { message: eventsError.message })}</p>
        )}

        <div className="flex gap-2">
          {tabLink('/events', t('ev.7'), !inCommunities)}
          {tabLink('/events?tab=communities', t('ev.8'), inCommunities)}
        </div>

        {!inCommunities && (
          <>
            {(isStaff || postable.length > 0) && (
              <EventCreateForm userId={user.id} communities={postable} canPersonal={isStaff} />
            )}
            {upcoming.length === 0 && <p className="text-sm text-gray-400 text-center py-8">{t('ev.9')}</p>}
            {upcoming.map((e) => card(e))}
            {past.length > 0 && <h2 className="text-sm font-medium text-gray-500 pt-2">{t('ev.10')}</h2>}
            {past.map((e) => card(e, true))}
          </>
        )}

        {inCommunities && !activeCommunity && (
          <>
            {isStaff && <CommunityCreateForm userId={user.id} />}
            {communities.length === 0 && <p className="text-sm text-gray-400 text-center py-8">{t('ev.11')}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {communities.map((c) => (
                <Link key={c.id} href={`/events?tab=communities&c=${c.id}`} className="rounded-2xl border p-4 flex items-center gap-3"
                  style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
                  <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl shrink-0" style={{ background: c.color }}>{c.emoji}</div>
                  <div className="min-w-0">
                    <p className="font-medium leading-tight truncate">{c.name}</p>
                    <p className="text-xs text-gray-500">{t('ev.followers_n', { n: followers.filter((f) => f.community_id === c.id).length })}</p>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}

        {inCommunities && activeCommunity && (
          <>
            <Link href="/events?tab=communities" className="text-sm text-gray-500">{t('ev.12')}</Link>
            <div className="rounded-2xl border p-5 space-y-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-full flex items-center justify-center text-3xl shrink-0" style={{ background: activeCommunity.color }}>{activeCommunity.emoji}</div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-bold leading-tight">{activeCommunity.name}</h2>
                  <p className="text-xs text-gray-500">{t('ev.13', { length: editors.length })}</p>
                </div>
              </div>
              {activeCommunity.description && <p className="text-sm">{activeCommunity.description}</p>}
              <FollowButton
                communityId={activeCommunity.id}
                userId={user.id}
                initialFollowing={followers.some((f) => f.community_id === activeCommunity.id && f.user_id === user.id)}
                initialCount={followers.filter((f) => f.community_id === activeCommunity.id).length}
              />
            </div>
            {canManage && <EditorsManager communityId={activeCommunity.id} editors={editors} />}
            {canPostHere && <EventCreateForm userId={user.id} canPersonal={false} fixedCommunityId={activeCommunity.id} />}
            {upcoming.length === 0 && past.length === 0 && <p className="text-sm text-gray-400 text-center py-8">{t('ev.14')}</p>}
            {upcoming.map((e) => card(e))}
            {past.length > 0 && <h2 className="text-sm font-medium text-gray-500 pt-2">{t('ev.10')}</h2>}
            {past.map((e) => card(e, true))}
          </>
        )}
      </div>
    </AppShell>
  )
}
