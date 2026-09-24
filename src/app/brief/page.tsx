import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import InsightList from '@/components/InsightList'
import { teacherInsights } from '@/lib/insights'
import { bellByNumber, lessonNumber } from '@/lib/bells'
import { fmtDate } from '@/lib/thesis'
import { CalendarClock, MessageSquare, FileClock, Clock, MapPin, Sparkles } from 'lucide-react'

const cardStyle = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' } as const

function dowToday() {
  const d = new Date().getDay()
  return d === 0 ? 7 : d
}

type LessonRow = {
  id: string
  start_time: string
  end_time: string
  room: string | null
  teacher_subject_id: string
}

type AssignmentMeta = { subjectName: string; groupName: string }

export default async function BriefPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'teacher') redirect('/dashboard')

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  // ===== Сегодняшние уроки =====
  const { data: assignments } = await supabase
    .from('teacher_subjects')
    .select('id, subjects(name), groups(name)')
    .eq('teacher_id', user.id)

  const assignList = assignments ?? []
  const assignMeta = new Map<string, AssignmentMeta>()
  for (const a of assignList) {
    const subj = Array.isArray(a.subjects) ? a.subjects[0] : a.subjects
    const grp = Array.isArray(a.groups) ? a.groups[0] : a.groups
    assignMeta.set(a.id, { subjectName: subj?.name ?? '—', groupName: grp?.name ?? '—' })
  }

  const assignmentIds = assignList.map((a) => a.id)
  const { data: lessonRows } = assignmentIds.length
    ? await supabase
        .from('lessons')
        .select('id, start_time, end_time, room, teacher_subject_id')
        .in('teacher_subject_id', assignmentIds)
        .eq('day_of_week', dowToday())
        .order('start_time')
    : { data: [] as LessonRow[] }

  const todayLessons = (lessonRows ?? []) as LessonRow[]
  const todayLabel = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

  // ===== Отстающие студенты =====
  const insights = await teacherInsights(supabase, user.id)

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
  const today = new Date().toISOString().slice(0, 10)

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
              Брифинг дня
            </h1>
            <p className="text-sm text-gray-500 capitalize">{todayLabel}</p>
          </div>
        </div>

        <div className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
            <CalendarClock size={15} />
            Сегодняшние уроки
          </h2>
          {todayLessons.length === 0 ? (
            <div className="rounded-xl border p-5 text-center text-sm text-gray-500" style={cardStyle}>
              Сегодня уроков нет
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border" style={cardStyle}>
              {todayLessons.map((l, i) => {
                const meta = assignMeta.get(l.teacher_subject_id)
                const num = lessonNumber(l.start_time) ?? bellByNumber(0)?.n
                return (
                  <div
                    key={l.id}
                    className="flex items-center gap-3 px-4 py-3"
                    style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                  >
                    <div
                      className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-white"
                      style={{ background: 'var(--color-primary)' }}
                    >
                      {num !== null && num !== undefined ? (
                        <>
                          <span className="text-base font-bold leading-none">{num}</span>
                          <span className="mt-0.5 text-[9px] leading-none opacity-80">урок</span>
                        </>
                      ) : (
                        <Clock size={18} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{meta?.subjectName ?? '—'}</div>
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

        <div className="mb-8">
          <InsightList insights={insights} title="Требует внимания" />
        </div>

        <div className="mb-8">
          <a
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
              <div className="text-sm font-semibold">Сообщения</div>
              <div className="text-xs text-gray-500">
                {totalUnread > 0 ? `Непрочитанных: ${totalUnread}` : 'Вы всё прочитали'}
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
          </a>
        </div>

        {thesisList.length > 0 && (
          <div>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
              <FileClock size={15} />
              Ближайшие дедлайны дипломов
            </h2>
            {upcomingMilestones.length === 0 ? (
              <div className="rounded-xl border p-5 text-center text-sm text-gray-500" style={cardStyle}>
                Нет незавершённых этапов с дедлайнами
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
                        {overdue ? 'Просрочено · ' : 'Срок · '}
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
