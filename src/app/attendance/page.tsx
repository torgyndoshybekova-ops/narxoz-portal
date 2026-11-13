import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AttendanceGrid from '@/components/AttendanceGrid'
import { cardStyle } from '@/components/adminStyles'
import { fmtDate } from '@/lib/thesis'
import { ClipboardCheck } from 'lucide-react'
import Link from 'next/link'
import { getI18n } from '@/lib/i18n/server'
import { isNonAcademic } from '@/lib/academicRoles'

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium"
      style={
        active
          ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }
          : { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }
      }
    >
      {children}
    </Link>
  )
}

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const { t } = await getI18n()
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}
      >
        <ClipboardCheck size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('grades.69')}
        </h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
    </div>
  )

  // ===== СТУДЕНТ / РОДИТЕЛЬ =====
  if (profile.role === 'student' || profile.role === 'parent') {
    const targetId = profile.role === 'student' ? user.id : profile.child_id

    if (!targetId) {
      return (
        <AppShell {...shell}>
          <div className={wrap}>
            {header(t('grades.70'))}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('grades.54')}
            </div>
          </div>
        </AppShell>
      )
    }

    const [attRes, subjectsRes] = await Promise.all([
      supabase.from('attendance').select('*').eq('student_id', targetId).order('lesson_date', { ascending: false }),
      supabase.from('subjects').select('id, name'),
    ])
    const att = attRes.data ?? []
    const subjectName = new Map<string, string>()
    for (const s of subjectsRes.data ?? []) subjectName.set(s.id, s.name)

    const bySubject = new Map<string, { total: number; present: number; late: number; absent: number; excused: number }>()
    for (const r of att) {
      const cur = bySubject.get(r.subject_id) ?? { total: 0, present: 0, late: 0, absent: 0, excused: 0 }
      cur.total += 1
      cur[r.status as 'present' | 'late' | 'absent' | 'excused'] += 1
      bySubject.set(r.subject_id, cur)
    }
    const subjectIds = Array.from(bySubject.keys()).sort((a, b) =>
      (subjectName.get(a) || '').localeCompare(subjectName.get(b) || '', 'ru')
    )
    const problems = att.filter((r) => r.status === 'absent' || r.status === 'late').slice(0, 15)

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(t('grades.70'))}
          {subjectIds.length === 0 ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('grades.71')}
            </div>
          ) : (
            <>
              <div className="mb-6 overflow-hidden rounded-xl border" style={cardStyle}>
                {subjectIds.map((sid, i) => {
                  const st = bySubject.get(sid)!
                  // как на «Оценках» и «Моём ребёнке»: опоздал или по уважительной — тоже не прогул
                  const pct = Math.round(((st.present + st.late + st.excused) / st.total) * 100)
                  const tone = pct >= 90 ? '#15803D' : pct >= 75 ? '#B45309' : '#C41230'
                  return (
                    <div
                      key={sid}
                      className="flex items-center gap-3 px-4 py-3"
                      style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{subjectName.get(sid) || '—'}</div>
                        <div className="text-xs text-gray-500">
                          {t('grades.present_of', { n: st.present, total: st.total })}
                          {st.late > 0 ? t('grades.72', { late: st.late }) : ''}
                          {st.absent > 0 ? t('grades.73', { absent: st.absent }) : ''}
                          {st.excused > 0 ? t('grades.74', { excused: st.excused }) : ''}
                        </div>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold"
                        style={{ background: 'var(--tint-neutral)', color: tone }}
                      >
                        {pct}%
                      </span>
                    </div>
                  )
                })}
              </div>

              {problems.length > 0 && (
                <>
                  <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
                    {t('grades.75')}
                  </h2>
                  <div className="overflow-hidden rounded-xl border" style={cardStyle}>
                    {problems.map((r, i) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                        style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{subjectName.get(r.subject_id) || '—'}</div>
                          <div className="text-xs text-gray-500">{fmtDate(r.lesson_date)}</div>
                        </div>
                        <span
                          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                          style={
                            r.status === 'absent'
                              ? { background: 'var(--tint-red)', color: '#C41230' }
                              : { background: 'var(--tint-amber)', color: '#B45309' }
                          }
                        >
                          {r.status === 'absent' ? t('grades.76') : t('grades.77')}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== ПРЕПОДАВАТЕЛЬ / АДМИН =====
  let assignQuery = supabase.from('teacher_subjects').select('id, teacher_id, subject_id, group_id')
  if (profile.role === 'teacher') assignQuery = assignQuery.eq('teacher_id', user.id)
  const [assignRes, subjectsRes, groupsRes] = await Promise.all([
    assignQuery,
    supabase.from('subjects').select('id, name'),
    supabase.from('groups').select('id, name'),
  ])
  const subjectName = new Map<string, string>()
  for (const s of subjectsRes.data ?? []) subjectName.set(s.id, s.name)
  const groupName = new Map<string, string>()
  for (const g of groupsRes.data ?? []) groupName.set(g.id, g.name)

  const assignments = (assignRes.data ?? [])
    .map((a) => ({ ...a, label: `${subjectName.get(a.subject_id) || '?'} · ${groupName.get(a.group_id) || '?'}` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'))

  if (assignments.length === 0) {
    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(t('grades.78'))}
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('grades.57')}
          </div>
        </div>
      </AppShell>
    )
  }

  const selected = assignments.find((a) => a.id === sp.a) ?? assignments[0]

  const [studentsRes, attRes] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email').eq('role', 'student').eq('group_id', selected.group_id),
    supabase
      .from('attendance')
      .select('id, student_id, lesson_date, status')
      .eq('subject_id', selected.subject_id)
      .eq('group_id', selected.group_id),
  ])

  const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
    (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '', 'ru')
  )

  return (
    <AppShell {...shell}>
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
        {header(t('grades.78'))}

        <div className="mb-4 flex flex-wrap gap-2">
          {assignments.map((a) => (
            <Chip key={a.id} href={`/attendance?a=${a.id}`} active={a.id === selected.id}>
              {a.label}
            </Chip>
          ))}
        </div>

        <AttendanceGrid
          key={selected.id}
          students={sortedStudents}
          initialRows={(attRes.data ?? []) as never}
          subjectId={selected.subject_id}
          groupId={selected.group_id}
        />
      </div>
    </AppShell>
  )
}
