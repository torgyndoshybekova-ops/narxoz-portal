import { redirect } from 'next/navigation'
import Link from 'next/link'
import { dbMsg } from '@/lib/dbError'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import EventActions from '@/components/EventActions'
import CheckinPanel from '@/components/CheckinPanel'
import StudentCheckin from '@/components/StudentCheckin'
import EventGallery from '@/components/EventGallery'
import PinButton from '@/components/PinButton'
import { Pin, Star, Users, BarChart3 } from 'lucide-react'
import Avatar from '@/components/Avatar'
import EventPoster from '@/components/events/EventPoster'
import EventRating from '@/components/events/EventRating'
import IdeasBoard, { type Idea } from '@/components/events/IdeasBoard'
import Leaderboard, { type GroupRow } from '@/components/events/Leaderboard'
import AnnouncementsBoard, { type Announcement } from '@/components/events/AnnouncementsBoard'
import { EVENT_KINDS, KIND, kindOf, type AchievementStats } from '@/lib/eventKinds'
import EventCreateForm, { type PostableCommunity } from '@/components/EventCreateForm'
import { FollowButton, CommunityCreateForm, EditorsManager } from '@/components/CommunityComponents'
import { fmtEventDate, type EventRow } from '@/lib/events'
import { getI18n } from '@/lib/i18n/server'
import StoriesBar from '@/components/stories/StoriesBar'

type Community = { id: string; name: string; description: string | null; emoji: string; color: string; created_by: string }
type Person = { id: string; full_name: string | null; email: string | null }

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null)
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string; k?: string }> }) {
  const { t, lang } = await getI18n()
  const { tab, c: communityParam, k: kindParam } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const isStaff = profile.role === 'admin' || profile.role === 'teacher' || profile.role === 'educator'
  const isMod = profile.role === 'admin' || profile.role === 'educator'
  const isStudent = profile.role === 'student'
  const inCommunities = tab === 'communities'
  const inIdeas = tab === 'ideas'
  const inRating = tab === 'rating'
  const inNews = tab === 'news'
  const inFeed = !inCommunities && !inIdeas && !inRating && !inNews
  const kindFilter = kindParam && (EVENT_KINDS as readonly string[]).includes(kindParam) ? kindParam : null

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
  if (kindFilter && inFeed) q = q.eq('kind', kindFilter)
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

  // сводка по мероприятиям (места, очередь, пришли, оценка) — одним запросом
  // самые новые/будущие первыми: при >200 событий без статистики останутся старые, а не предстоящие
  const ids = [...events].sort((a, b) => b.starts_at.localeCompare(a.starts_at)).map((e) => e.id).slice(0, 200)
  type Stat = { event_id: string; going: number; waitlist: number; checkins: number; rating: number | null; ratings: number }
  const [{ data: statRows }, { data: myGoingRows }, { data: myRatingRows }, { data: mates }] = await Promise.all([
    ids.length ? supabase.rpc('event_stats', { p_ids: ids }) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from('event_going').select('event_id').eq('user_id', user.id).eq('waitlist', false).in('event_id', ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from('event_ratings').select('event_id, stars, comment').eq('user_id', user.id).in('event_id', ids) : Promise.resolve({ data: [] }),
    // «из вашей группы идут» — для студента
    ids.length && isStudent && profile.group_id
      ? supabase.from('event_going').select('event_id, user_id, profiles!inner(full_name, avatar_url, group_id)').in('event_id', ids).eq('waitlist', false).eq('profiles.group_id', profile.group_id).neq('user_id', user.id)
      : Promise.resolve({ data: [] }),
  ])
  const stats = new Map(((statRows || []) as Stat[]).map((s) => [s.event_id, s]))
  const myGoing = new Set(((myGoingRows || []) as { event_id: string }[]).map((r) => r.event_id))
  const myRatings = new Map(((myRatingRows || []) as { event_id: string; stars: number; comment: string | null }[]).map((r) => [r.event_id, r]))
  type Mate = { event_id: string; user_id: string; profiles: { full_name: string | null; avatar_url: string | null } | { full_name: string | null; avatar_url: string | null }[] | null }
  const matesBy = new Map<string, { id: string; name: string; avatar: string | null }[]>()
  for (const m of (mates || []) as unknown as Mate[]) {
    const p = one(m.profiles)
    const list = matesBy.get(m.event_id) ?? []
    list.push({ id: m.user_id, name: p?.full_name || '—', avatar: p?.avatar_url ?? null })
    matesBy.set(m.event_id, list)
  }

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
    const ek = KIND[kindOf(e.kind)]
    const st = stats.get(e.id)
    const mates = matesBy.get(e.id) ?? []
    const canStats = isMod || e.created_by === user.id || profile.role === 'director' || profile.role === 'deputy'
    const canRate = faded && (myGoing.has(e.id) || checked.has(e.id))
    const dateLabel = fmtEventDate(e.starts_at, lang)
    const posterEvent = { id: e.id, title: e.title, starts_at: e.starts_at, location: e.location, description: e.description, kind: e.kind ?? 'other', capacity: e.capacity ?? null, points: pts, emoji: e.emoji }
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
        <EventGallery images={e.images} emoji={e.emoji} color={comm?.color ?? ek.color} />
        <div className="p-4 space-y-2">
          <Link href={`/events?k=${kindOf(e.kind)}`} className="ev-kind-tag" style={{ ['--k' as string]: ek.color }}>{ek.emoji} {t(ek.label)}</Link>
          <h2 className="font-display text-lg font-bold">{e.title}</h2>
          <p className="text-sm text-gray-500">{fmtEventDate(e.starts_at, lang)}{e.location ? ` · ${e.location}` : ''}{pts > 0 && <span className="ml-2 inline-flex items-center gap-0.5 font-medium" style={{ color: '#d97706' }}><Star size={13} /> {t('edu.ev_points', { n: pts })}</span>}</p>
          {e.description && <p className="text-sm whitespace-pre-wrap">{e.description}</p>}
          {faded && st && st.ratings > 0 && (
            <p className="flex items-center gap-1 text-sm font-semibold text-amber-600"><Star size={15} fill="currentColor" /> {Number(st.rating).toFixed(1)} <span className="font-normal text-gray-500">· {t('ev2.ratings_n', { n: st.ratings })}</span></p>
          )}
          <EventActions eventId={e.id} userId={user.id} capacity={e.capacity ?? null} ended={faded} />
          {mates.length > 0 && !faded && (
            <div className="ev-mates">
              <div className="flex -space-x-2">
                {mates.slice(0, 5).map((m) => <span key={m.id} className="rounded-full ring-2 ring-[var(--color-surface)]"><Avatar name={m.name} role="student" size={26} avatarUrl={m.avatar} userId={m.id} /></span>)}
              </div>
              <span className="text-xs font-medium"><Users size={13} className="mr-1 inline" />{t('ev2.mates', { n: mates.length })}</span>
            </div>
          )}
          {canRate && <EventRating eventId={e.id} userId={user.id} initial={myRatings.get(e.id) ?? null} />}
          {canStats && st && (
            <div className="ev-stats">
              <BarChart3 size={15} className="shrink-0" style={{ color: 'var(--color-primary)' }} />
              <span>{t('ev2.st_going', { n: st.going })}</span>
              {st.waitlist > 0 && <span>{t('ev2.queue_n', { n: st.waitlist })}</span>}
              {faded && <span>{t('ev2.st_came', { n: st.checkins })}{st.going > 0 ? ` (${Math.round((st.checkins / st.going) * 100)}%)` : ''}</span>}
              {faded && st.ratings > 0 && <span>★ {Number(st.rating).toFixed(1)}</span>}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {!faded && <EventPoster event={posterEvent} dateLabel={dateLabel} />}
            {faded && canStats && st && <EventPoster event={posterEvent} dateLabel={dateLabel} results={{ came: st.checkins, going: st.going, rating: st.rating === null ? null : Number(st.rating), ratings: st.ratings }} />}
          </div>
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

  // идеи: список, голоса, авторы
  let ideas: Idea[] = []
  if (inIdeas) {
    const [{ data: ideaRows }, { data: voteRows }] = await Promise.all([
      supabase.from('event_ideas').select('id, author_id, title, description, kind, status, reply, created_at, profiles!event_ideas_author_id_fkey(full_name)').order('created_at', { ascending: false }).limit(200),
      supabase.from('event_idea_votes').select('idea_id, user_id'),
    ])
    const votes = (voteRows || []) as { idea_id: string; user_id: string }[]
    ideas = ((ideaRows || []) as unknown as (Omit<Idea, 'author' | 'votes' | 'voted'> & { profiles: { full_name: string | null } | { full_name: string | null }[] | null })[]).map((i) => ({
      ...i, author: one(i.profiles)?.full_name ?? null,
      votes: votes.filter((v) => v.idea_id === i.id).length, voted: votes.some((v) => v.idea_id === i.id && v.user_id === user.id),
    }))
  }
  // рейтинг групп и мои достижения
  let board: GroupRow[] = []
  let myAch: AchievementStats | null = null
  if (inRating) {
    const [{ data: lb }, { data: ach }] = await Promise.all([
      supabase.rpc('group_leaderboard', { p_days: 30 }),
      isStudent ? supabase.rpc('user_achievements', { p_user: user.id }) : Promise.resolve({ data: null }),
    ])
    board = (lb || []) as GroupRow[]
    myAch = (ach as AchievementStats | null) ?? null
  }

  // анонсы: отправленные (по аудитории — RLS), мои предложения, очередь SMM
  let annPublished: Announcement[] = []
  let annMine: Announcement[] = []
  let annQueue: Announcement[] = []
  let canPropose = false
  const isSmm = profile.role === 'smm' || profile.role === 'admin'
  let annPending = 0
  if (isSmm) {
    const { count } = await supabase.from('announcements').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    annPending = count || 0
  }
  if (inNews) {
    const [{ data: annRows }, { data: cp }] = await Promise.all([
      supabase.from('announcements').select('id, author_id, title, body, emoji, audience, status, review_note, created_at, published_at, profiles!announcements_author_id_fkey(full_name)').order('created_at', { ascending: false }).limit(200),
      supabase.rpc('can_propose_announcement'),
    ])
    canPropose = cp === true
    const all = ((annRows || []) as unknown as (Omit<Announcement, 'author'> & { profiles: { full_name: string | null } | { full_name: string | null }[] | null })[]).map((a) => ({ ...a, author: one(a.profiles)?.full_name ?? null }))
    annPublished = all.filter((a) => a.status === 'published').sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))
    annQueue = isSmm ? all.filter((a) => a.status === 'pending').reverse() : []
    annMine = all.filter((a) => a.author_id === user.id && a.status !== 'published' && !(isSmm && a.status === 'pending'))
  }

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
          <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{t('ev.6', { message: dbMsg(eventsError.message, t) })}</p>
        )}

        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {tabLink('/events', t('ev.7'), inFeed)}
          {tabLink('/events?tab=news', annPending > 0 ? `${t('ann.tab')} · ${annPending}` : t('ann.tab'), inNews)}
          {tabLink('/events?tab=ideas', t('ev2.tab_ideas'), inIdeas)}
          {tabLink('/events?tab=rating', t('ev2.tab_rating'), inRating)}
          {tabLink('/events?tab=communities', t('ev.8'), inCommunities)}
        </div>

        {inNews && <AnnouncementsBoard published={annPublished} mine={annMine} queue={annQueue} userId={user.id} canPropose={canPropose} isSmm={isSmm} />}
        {inIdeas && <IdeasBoard ideas={ideas} userId={user.id} canModerate={isMod} />}
        {inRating && <Leaderboard rows={board} myGroupId={profile.group_id ?? null} days={30} stats={myAch} t={t} />}

        {inFeed && (
          <>
            {/* сторис организаторов и сообществ (24 часа) */}
            <StoriesBar me={user.id} canPost={isMod || profile.role === 'smm' || postable.length > 0} communities={postable} />
            {/* фильтр по типам */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              <Link href="/events" className="ev-kind-chip shrink-0" data-on={!kindFilter} style={{ ['--k' as string]: 'var(--color-primary)' }}>{t('ev2.all_kinds')}</Link>
              {EVENT_KINDS.map((k) => (
                <Link key={k} href={`/events?k=${k}`} className="ev-kind-chip shrink-0" data-on={kindFilter === k} style={{ ['--k' as string]: KIND[k].color }}>{KIND[k].emoji} {t(KIND[k].label)}</Link>
              ))}
            </div>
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
