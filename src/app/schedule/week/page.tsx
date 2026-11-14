import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import PrintButton from '@/components/PrintButton'
import ScheduleViewSwitch from '@/components/ScheduleViewSwitch'
import { cardStyle } from '@/components/adminStyles'
import { BELLS, LUNCH, lessonNumber } from '@/lib/bells'
import { MapPin } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import Link from 'next/link'
import { almatyNow } from '@/lib/almatyTime'
import { academicWeek, addDaysISO, runsOn } from '@/lib/weekParity'

type One<T> = T | T[] | null

type Lesson = {
  id: string
  day_of_week: number
  start_time: string
  end_time: string
  room: string | null
  week_type?: string | null
  teacher_subjects: {
    teacher_id: string
    group_id: string
    subjects: One<{ name: string }>
    groups: One<{ name: string }>
    profiles: One<{ full_name: string | null }>
  } | null
}

function one<T>(x: One<T> | undefined): T | null {
  if (Array.isArray(x)) return x[0] ?? null
  return x ?? null
}


type Col = { key: string; label: string; time: string; kind: 'lesson' | 'lunch' | 'other' }

export default async function ScheduleWeekPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const { t } = await getI18n()
  // таблица на эту или следующую неделю: уроки «через неделю» показываются только в свою неделю
  const next = (await searchParams).w === 'next'
  const week = academicWeek(addDaysISO(almatyNow().dateISO, next ? 7 : 0))
  const DAYS_SHORT = ['', t('sched.8'), t('sched.9'), t('sched.10'), t('sched.11'), t('sched.12'), t('sched.13'), t('sched.14')]
  const DAYS = ['', t('sched.1'), t('sched.2'), t('sched.3'), t('sched.4'), t('sched.5'), t('sched.6'), t('sched.7')]
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  let parentGroupId: string | null = null
  if (profile.role === 'parent' && profile.child_id) {
    const { data: child } = await supabase.from('profiles').select('group_id').eq('id', profile.child_id).single()
    parentGroupId = child?.group_id ?? null
  }

  // фильтруем в базе, а не в памяти: студенту и родителю — уроки группы, преподавателю — свои; администрации — всё
  const scope =
    profile.role === 'student' ? { col: 'teacher_subjects.group_id', v: profile.group_id as string | null }
    : profile.role === 'parent' ? { col: 'teacher_subjects.group_id', v: parentGroupId }
    : profile.role === 'teacher' ? { col: 'teacher_subjects.teacher_id', v: user.id }
    : null
  let lessonsQuery = supabase
    .from('lessons')
    .select(`*, teacher_subjects${scope ? '!inner' : ''}(*, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name))`)
    .order('day_of_week')
    .order('start_time')
  if (scope) lessonsQuery = lessonsQuery.eq(scope.col, scope.v ?? '00000000-0000-0000-0000-000000000000') // нет группы — нет уроков
  const { data: allLessons } = await lessonsQuery
  const lessons = ((allLessons ?? []) as unknown as Lesson[]).filter((l) => runsOn(l.week_type, week.parity))

  const hasOther = lessons.some((l) => lessonNumber(l.start_time) === null)

  const cols: Col[] = [
    ...BELLS.filter((b) => b.n <= 3).map((b) => ({
      key: `l${b.n}`,
      label: t('sched.35', { n: b.n }),
      time: `${b.start}–${b.end}`,
      kind: 'lesson' as const,
    })),
    { key: 'lunch', label: t('sched.36'), time: `${LUNCH.start}–${LUNCH.end}`, kind: 'lunch' as const },
    ...BELLS.filter((b) => b.n > 3).map((b) => ({
      key: `l${b.n}`,
      label: t('sched.35', { n: b.n }),
      time: `${b.start}–${b.end}`,
      kind: 'lesson' as const,
    })),
    ...(hasOther ? [{ key: 'other', label: t('sched.37'), time: t('sched.38'), kind: 'other' as const }] : []),
  ]

  const cell = new Map<string, Lesson[]>()
  for (const l of lessons) {
    const n = lessonNumber(l.start_time)
    const key = `${l.day_of_week}-${n === null ? 'other' : `l${n}`}`
    if (!cell.has(key)) cell.set(key, [])
    cell.get(key)!.push(l)
  }

  const days = [1, 2, 3, 4, 5]
  if (lessons.some((l) => l.day_of_week === 6)) days.push(6)
  if (lessons.some((l) => l.day_of_week === 7)) days.push(7)

  const wd = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Almaty' }).format(new Date())
  const todayNum = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd) + 1

  function secondLine(l: Lesson) {
    const ts = l.teacher_subjects
    const group = one(ts?.groups)?.name
    const teacher = one(ts?.profiles)?.full_name
    if (profile.role === 'teacher') return group || ''
    if (profile.role === 'admin' || profile.role === 'deputy') return [group, teacher].filter(Boolean).join(' · ')
    return teacher || ''
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="space-y-6 p-5 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('sched.15')}</h1>
            <p className="mt-1 text-sm text-gray-500 sm:text-base">
              {profile.role === 'admin' || profile.role === 'deputy' ? t('sched.39') : t('sched.40')}
            </p>
            <p className="mt-2 inline-flex rounded-full px-3 py-1 text-xs font-semibold" title={t('wk.hint')} style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
              {t('wk.now', { n: week.n, p: t(week.parity === 'odd' ? 'wk.p_odd' : 'wk.p_even') })}
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border p-0.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} role="group" aria-label={t('wk.label')}>
              {[false, true].map((isNext) => (
                <Link
                  key={String(isNext)}
                  href={isNext ? '/schedule/week?w=next' : '/schedule/week'}
                  aria-current={isNext === next ? 'page' : undefined}
                  className="rounded-full px-3 py-1.5"
                  style={isNext === next ? { background: 'var(--color-primary)', color: '#fff' } : undefined}
                >
                  {t(isNext ? 'wk.next' : 'wk.this')}
                </Link>
              ))}
            </div>
            <ScheduleViewSwitch active="table" />
            <PrintButton />
          </div>
        </div>

        {lessons.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-sm text-gray-500" style={cardStyle}>
            {t('sched.41')}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border" style={cardStyle}>
            <table className="w-full min-w-[1000px] border-collapse text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <th
                    className="sticky left-0 z-10 w-24 px-3 py-3 text-left text-xs font-medium text-gray-500"
                    style={{ background: 'var(--color-surface)' }}
                  >
                    {t('sched.21')}
                  </th>
                  {cols.map((c) => (
                    <th
                      key={c.key}
                      className={'px-2 py-3 text-center ' + (c.kind === 'lunch' ? 'w-20' : '')}
                      style={c.kind === 'lunch' ? { background: 'var(--tint-neutral)' } : undefined}
                    >
                      <div className="text-sm font-bold">{c.label}</div>
                      <div className="text-[11px] font-normal text-gray-500">{c.time}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => {
                  const isToday = !next && d === todayNum
                  const rowBg = isToday ? 'var(--tint-red)' : 'var(--color-surface)'
                  return (
                    <tr key={d} style={{ borderTop: '1px solid var(--color-border)', background: rowBg }}>
                      <td
                        className="sticky left-0 z-10 px-3 py-3 align-top font-semibold"
                        style={{ background: rowBg, color: isToday ? 'var(--color-primary)' : undefined }}
                      >
                        <span className="hidden sm:inline">{DAYS[d]}</span>
                        <span className="sm:hidden">{DAYS_SHORT[d]}</span>
                      </td>
                      {cols.map((c) => {
                        if (c.kind === 'lunch') {
                          return <td key={c.key} style={{ background: 'var(--tint-neutral)' }} />
                        }
                        const items = cell.get(`${d}-${c.key}`) ?? []
                        return (
                          <td key={c.key} className="px-1.5 py-2 align-top">
                            <div className="flex flex-col gap-1.5">
                              {items.map((l) => {
                                const name = one(l.teacher_subjects?.subjects)?.name || '—'
                                const second = secondLine(l)
                                return (
                                  <div
                                    key={l.id}
                                    className="rounded-lg px-2 py-1.5 text-left"
                                    style={{ background: 'var(--tint-green)', borderLeft: '3px solid #0F766E' }}
                                  >
                                    <div className="text-xs font-semibold leading-tight">{name}</div>
                                    {c.kind === 'other' && (
                                      <div className="text-[11px] text-gray-500">
                                        {l.start_time?.slice(0, 5)}–{l.end_time?.slice(0, 5)}
                                      </div>
                                    )}
                                    {second && (
                                      <div className="mt-0.5 text-[11px] leading-tight text-gray-600">{second}</div>
                                    )}
                                    {l.room && (
                                      <div className="mt-0.5 flex items-center gap-0.5 text-[11px] text-gray-500">
                                        <MapPin size={10} />
                                        {l.room}
                                      </div>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  )
}
