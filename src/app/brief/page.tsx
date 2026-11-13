import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import InsightList from '@/components/InsightList'
import { teacherInsights } from '@/lib/insights'
import { bellByNumber, lessonNumber } from '@/lib/bells'
import { fmtDate } from '@/lib/thesis'
import { almatyNow, toMinutes } from '@/lib/almatyTime'
import { fmtEventDate } from '@/lib/events'
import { CalendarClock, MessageSquare, FileClock, Clock, MapPin, Sparkles, PartyPopper, Flame, ClipboardCheck, GraduationCap } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES } from '@/lib/i18n/dict'

const cardStyle = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' } as const

type LessonRow = {
  id: string
  start_time: string
  end_time: string
  room: string | null
  teacher_subject_id: string
}

type AssignmentMeta = { subjectName: string; groupName: string; subjectId: string; groupId: string }

export default async function BriefPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'teacher') redirect('/dashboard')

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  // ===== Сегодняшние уроки =====
  const nowA = almatyNow()
  const { data: assignments } = await supabase
    .from('teacher_subjects')
    .select('id, subject_id, group_id, subjects(name), groups(name)')
    .eq('teacher_id', user.id)

  const assignList = assignments ?? []
  const assignMeta = new Map<string, AssignmentMeta>()
  for (const a of assignList) {
    const subj = Array.isArray(a.subjects) ? a.subjects[0] : a.subjects
    const grp = Array.isArray(a.groups) ? a.groups[0] : a.groups
    assignMeta.set(a.id, { subjectName: subj?.name ?? '—', groupName: grp?.name ?? '—', subjectId: a.subject_id, groupId: a.group_id })
  }

  const assignmentIds = assignList.map((a) => a.id)
  const { data: lessonRows } = assignmentIds.length
    ? await supabase
        .from('lessons')
        .select('id, start_time, end_time, room, teacher_subject_id')
        .in('teacher_subject_id', assignmentIds)
        .eq('day_of_week', nowA.dow)
        .order('start_time')
    : { data: [] as LessonRow[] }

  const todayLessons = (lessonRows ?? []) as LessonRow[]
  const todayLabel = new Date().toLocaleDateString(LOCALES[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' })

  // Что уже отмечено сегодня: оценки и посещаемость по паре (предмет + группа)
  const [{ data: gradesToday }, { data: attToday }] = await Promise.all([
    supabase.from('grades').select('subject_id, group_id').eq('teacher_id', user.id).eq('lesson_date', nowA.dateISO),
    supabase.from('attendance').select('subject_id, group_id').eq('teacher_id', user.id).eq('lesson_date', nowA.dateISO),
  ])
  const gradedKeys = new Set((gradesToday ?? []).map((g) => `${g.subject_id}:${g.group_id}`))
  const attKeys = new Set((attToday ?? []).map((g) => `${g.subject_id}:${g.group_id}`))
  const nextLessonId = todayLessons.find((l) => toMinutes(l.start_time) > nowA.minutes)?.id
  const todoLessons = todayLessons.filter((l) => {
    const m = assignMeta.get(l.teacher_subject_id)
    if (!m || toMinutes(l.start_time) > nowA.minutes) return false
    const key = `${m.subjectId}:${m.groupId}`
    return !gradedKeys.has(key) || !attKeys.has(key)
  })

  // ===== Что сейчас активно: ближайшие мероприятия и самый обсуждаемый чат =====
  const { data: upcomingEvents } = await supabase
    .from('events')
    .select('id, title, emoji, starts_at, location')
    .gte('starts_at', new Date().toISOString())
    .order('starts_at', { ascending: true })
    .limit(3)
  // eslint-disable-next-line react-hooks/purity
  const since24 = new Date(Date.now() - 24 * 3600_000).toISOString()
  const { count: commentsDay } = await supabase
    .from('event_comments')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', since24)
  const { data: recentMsgs } = await supabase.from('messages').select('channel_id').gte('created_at', since24).limit(1000)
  const perChannel = new Map<string, number>()
  for (const r of recentMsgs ?? []) perChannel.set(r.channel_id, (perChannel.get(r.channel_id) ?? 0) + 1)
  const topChannelId = [...perChannel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const { data: topChannel } = topChannelId
    ? await supabase.from('channels').select('id, name').eq('id', topChannelId).maybeSingle()
    : { data: null }

  // ===== Отстающие студенты =====
  const insights = await teacherInsights(supabase, user.id, lang)

  // ===== Непрочитанные сообщения =====
  const { data: channels } = await supabase.from('channels').select('id')
  let unreadChannels = 0
  for (const c of channels ?? []) {
    const { data: readRow } = await supabase
      .from('channel_reads')
      .select('last_read_at')
      .eq('channel_id', c.id)
      .eq('user_id', user.id)
      .maybeSingle()
    const since = readRow?.last_read_at || '1970-01-01'
    const { count } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('channel_id', c.id)
      .neq('sender_id', user.id)
      .gt('created_at', since)
    unreadChannels += count || 0
  }

  const { count: unreadDm } = await supabase
    .from('direct_messages')
    .select('*', { count: 'exact', head: true })
    .eq('recipient_id', user.id)
    .is('read_at', null)

  const totalUnread = unreadChannels + (unreadDm || 0)

  // ===== Дедлайны дипломных работ (если руководитель) =====
  const { data: myTheses } = await supabase
    .from('theses')
    .select('id, title')
    .eq('supervisor_id', user.id)

  const thesisList = myTheses ?? []
  const thesisTitle = new Map(thesisList.map((t) => [t.id, t.title]))
  const thesisIds = thesisList.map((t) => t.id)

  const { data: milestoneRows } = thesisIds.length
    ? await supabase
        .from('thesis_milestones')
        .select('id, thesis_id, title, due_date')
        .in('thesis_id', thesisIds)
        .eq('done', false)
        .not('due_date', 'is', null)
        .order('due_date', { ascending: true })
        .limit(5)
    : { data: [] as { id: string; thesis_id: string; title: string; due_date: string }[] }

  const upcomingMilestones = milestoneRows ?? []
  const today = nowA.dateISO

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        <div className="mb-6 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
          >
            <Sparkles size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight capitalize" style={{ fontFamily: 'var(--font-display)' }}>
              {t('sched.56')}
            </h1>
            <p className="text-sm text-gray-500 capitalize">{todayLabel}</p>
          </div>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
            <CalendarClock size={15} />
            {t('sched.57')}
          </h2>
          {todayLessons.length === 0 ? (
            <div className="rounded-xl border p-5 text-center text-sm text-gray-500" style={cardStyle}>
              {t('sched.58')}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border" style={cardStyle}>
              {todayLessons.map((l, i) => {
                const meta = assignMeta.get(l.teacher_subject_id)
                const num = lessonNumber(l.start_time) ?? bellByNumber(0)?.n
                const isNow = nowA.minutes >= toMinutes(l.start_time) && nowA.minutes < toMinutes(l.end_time)
                const isPast = nowA.minutes >= toMinutes(l.end_time)
                const isNext = l.id === nextLessonId
                return (
                  <div
                    key={l.id}
                    className="flex items-center gap-3 px-4 py-3"
                    style={{
                      ...(i > 0 ? { borderTop: '1px solid var(--color-border)' } : {}),
                      ...(isNow ? { background: 'var(--tint-red)' } : {}),
                      ...(isPast ? { opacity: 0.55 } : {}),
                    }}
                  >
                    <div
                      className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-white"
                      style={{ background: 'var(--color-primary)' }}
                    >
                      {num !== null && num !== undefined ? (
                        <>
                          <span className="text-base font-bold leading-none">{num}</span>
                          <span className="mt-0.5 text-[9px] leading-none opacity-80">{t('sched.51')}</span>
                        </>
                      ) : (
                        <Clock size={18} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">
                        {meta?.subjectName ?? '—'}
                        {isNow && <span className="ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: 'var(--color-primary)' }}>{t('sched.31')}</span>}
                        {isNext && !isNow && <span className="ml-2 rounded-full border px-2 py-0.5 text-[10px] font-semibold" style={{ borderColor: 'var(--color-border)' }}>{t('sched.59')}</span>}
                      </div>
                      <div className="truncate text-xs text-gray-500">{meta?.groupName ?? '—'}</div>
                    </div>
                    <div className="shrink-0 text-right text-xs text-gray-500">
                      <div>{l.start_time?.slice(0, 5)}–{l.end_time?.slice(0, 5)}</div>
                      {l.room && (
                        <div className="mt-0.5 flex items-center justify-end gap-1">
                          <MapPin size={11} /> {l.room}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>


        {todoLessons.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
              <ClipboardCheck size={15} />
              {t('sched.60')}
            </h2>
            <div className="overflow-hidden rounded-xl border" style={cardStyle}>
              {todoLessons.map((l, i) => {
                const m = assignMeta.get(l.teacher_subject_id)!
                const key = `${m.subjectId}:${m.groupId}`
                return (
                  <div key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3" style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{m.subjectName} · {m.groupName}</div>
                      <div className="text-xs text-gray-500">
                        {!gradedKeys.has(key) && t('sched.61')}{!gradedKeys.has(key) && !attKeys.has(key) && ' · '}{!attKeys.has(key) && t('sched.62')}
                      </div>
                    </div>
                    <a href={`/grades?a=${l.teacher_subject_id}`} className="flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
                      <GraduationCap size={13} /> {t('grades.20')}
                    </a>
                    <a href="/attendance" className="flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
                      <ClipboardCheck size={13} /> {t('grades.69')}
                    </a>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
            <Flame size={15} />
            {t('sched.63')}
          </h2>
          <div className="overflow-hidden rounded-xl border" style={cardStyle}>
            {(upcomingEvents ?? []).map((e, i) => (
              <a key={e.id} href="/events" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--tint-neutral)]" style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl" style={{ background: 'var(--tint-red)' }}>{e.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{e.title}</div>
                  <div className="truncate text-xs text-gray-500">{fmtEventDate(e.starts_at, lang)}{e.location ? ` · ${e.location}` : ''}</div>
                </div>
                <PartyPopper size={15} className="shrink-0 text-gray-400" />
              </a>
            ))}
            {(upcomingEvents ?? []).length === 0 && <div className="px-4 py-4 text-sm text-gray-500">{t('sched.64')}</div>}
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t px-4 py-3 text-xs text-gray-500" style={{ borderColor: 'var(--color-border)' }}>
              <span>{t('sched.65')} <b>{commentsDay ?? 0}</b></span>
              <span>
                {t('sched.top_chat')}{' '}
                {topChannel ? <a href={`/messages/${topChannel.id}`} className="font-semibold underline">{topChannel.name} ({perChannel.get(topChannel.id)})</a> : '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="mb-8">
          <InsightList insights={insights} title={t('sched.66')} />
        </div>

        <div className="mb-8">
          <Link
            href="/messages"
            className="flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]"
            style={cardStyle}
          >
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}
            >
              <MessageSquare size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{t('sched.67')}</div>
              <div className="text-xs text-gray-500">
                {totalUnread > 0 ? t('sched.68', { totalUnread }) : t('sched.69')}
              </div>
            </div>
            {totalUnread > 0 && (
              <span
                className="inline-flex h-6 min-w-[1.5rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-semibold text-white"
                style={{ background: 'var(--color-primary)' }}
              >
                {totalUnread}
              </span>
            )}
          </Link>
        </div>

        {thesisList.length > 0 && (
          <div>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
              <FileClock size={15} />
              {t('sched.70')}
            </h2>
            {upcomingMilestones.length === 0 ? (
              <div className="rounded-xl border p-5 text-center text-sm text-gray-500" style={cardStyle}>
                {t('sched.71')}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border" style={cardStyle}>
                {upcomingMilestones.map((m, i) => {
                  const overdue = m.due_date < today
                  return (
                    <a
                      key={m.id}
                      href={`/thesis/${m.thesis_id}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--tint-neutral)]"
                      style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{m.title}</div>
                        <div className="truncate text-xs text-gray-500">{thesisTitle.get(m.thesis_id) ?? '—'}</div>
                      </div>
                      <div className="shrink-0 text-xs font-medium" style={{ color: overdue ? '#C41230' : '#6B7280' }}>
                        {overdue ? t('sched.72') : t('sched.73')}
                        {fmtDate(m.due_date)}
                      </div>
                    </a>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  )
}
