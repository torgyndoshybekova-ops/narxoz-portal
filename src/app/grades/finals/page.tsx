import { currentAcademicYear } from '@/lib/thesis'
import { done, failed } from '@/lib/feedback'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { cardStyle } from '@/components/adminStyles'
import FinalsForm from './FinalsForm'
import { Award, Download } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { Key } from '@/lib/i18n/dict'
import { isNonAcademic } from '@/lib/academicRoles'

const PERIODS: { key: string; type: string; number: number; label: Key; short: Key }[] = [
  { key: 'quarter-1', type: 'quarter', number: 1, label: 'grades.38', short: 'grades.39' },
  { key: 'quarter-2', type: 'quarter', number: 2, label: 'grades.40', short: 'grades.41' },
  { key: 'quarter-3', type: 'quarter', number: 3, label: 'grades.42', short: 'grades.43' },
  { key: 'quarter-4', type: 'quarter', number: 4, label: 'grades.44', short: 'grades.45' },
  { key: 'semester-1', type: 'semester', number: 1, label: 'grades.46', short: 'grades.47' },
  { key: 'semester-2', type: 'semester', number: 2, label: 'grades.48', short: 'grades.49' },
  { key: 'year-1', type: 'year', number: 1, label: 'grades.50', short: 'grades.50' },
  { key: 'exam-1', type: 'exam', number: 1, label: 'grades.51', short: 'grades.52' },
]


function gradeStyle(v: number) {
  if (v >= 80) return { background: 'var(--tint-green)', color: '#15803D' }
  if (v >= 50) return { background: 'var(--tint-amber)', color: '#B45309' }
  return { background: 'var(--tint-red)', color: '#C41230' }
}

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

async function saveFinals(formData: FormData) {
  'use server'
  const assignmentId = String(formData.get('assignment_id') || '')
  const year = Number(formData.get('year'))
  const ptype = String(formData.get('ptype') || '')
  const pnum = Number(formData.get('pnum'))
  if (!assignmentId || !year || !ptype || !pnum) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data: ts } = await supabase
    .from('teacher_subjects')
    .select('id, teacher_id, subject_id, group_id')
    .eq('id', assignmentId)
    .single()
  if (!ts) return

  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin' && me?.role !== 'deputy' && ts.teacher_id !== user.id) return

  const { data: students } = await supabase
    .from('profiles')
    .select('id')
    .eq('role', 'student')
    .eq('group_id', ts.group_id)

  const upserts: Record<string, unknown>[] = []
  const deletes: string[] = []

  for (const s of students ?? []) {
    const raw = String(formData.get(`v_${s.id}`) ?? '').trim()
    if (raw === '') {
      deletes.push(s.id)
      continue
    }
    const n = Math.round(Number(raw))
    if (!Number.isFinite(n) || n < 0 || n > 100) continue
    upserts.push({
      student_id: s.id,
      subject_id: ts.subject_id,
      group_id: ts.group_id,
      teacher_id: user.id,
      academic_year: year,
      period_type: ptype,
      period_number: pnum,
      value: n,
      updated_at: new Date().toISOString(),
    })
  }

  if (upserts.length) {
    const { error } = await supabase
      .from('final_grades')
      .upsert(upserts, { onConflict: 'student_id,subject_id,group_id,academic_year,period_type,period_number' })
    if (error) failed('/grades/finals', error.message)
  }
  if (deletes.length) {
    const { error } = await supabase
      .from('final_grades')
      .delete()
      .eq('subject_id', ts.subject_id)
      .eq('group_id', ts.group_id)
      .eq('academic_year', year)
      .eq('period_type', ptype)
      .eq('period_number', pnum)
      .in('student_id', deletes)
    if (error) failed('/grades/finals', error.message)
  }

  revalidatePath('/grades/finals')
  done('/grades/finals', 'fb.saved')
}

export default async function FinalsPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; p?: string; y?: string }>
}) {
  const { t } = await getI18n()
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const year = Number(sp.y) || currentAcademicYear()
  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
      >
        <Award size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('grades.53')}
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
          <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
            {header(t('grades.year_label', { y: `${year}/${String(year + 1).slice(2)}` }))}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('grades.54')}
            </div>
          </div>
        </AppShell>
      )
    }

    const [finalsRes, subjectsRes] = await Promise.all([
      supabase.from('final_grades').select('*').eq('student_id', targetId).eq('academic_year', year),
      supabase.from('subjects').select('id, name'),
    ])
    const finals = finalsRes.data ?? []
    const subjectName = new Map<string, string>()
    for (const s of subjectsRes.data ?? []) subjectName.set(s.id, s.name)

    const bySubject = new Map<string, Map<string, number>>()
    for (const f of finals) {
      if (!bySubject.has(f.subject_id)) bySubject.set(f.subject_id, new Map())
      bySubject.get(f.subject_id)!.set(`${f.period_type}-${f.period_number}`, f.value)
    }
    const subjectIds = Array.from(bySubject.keys()).sort((a, b) =>
      (subjectName.get(a) || '').localeCompare(subjectName.get(b) || '', 'ru')
    )

    return (
      <AppShell {...shell}>
        <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
          {header(t('grades.year_label', { y: `${year}/${String(year + 1).slice(2)}` }))}
          {subjectIds.length === 0 ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('grades.55')}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border" style={cardStyle}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500" style={{ borderColor: 'var(--color-border)' }}>
                    <th className="px-4 py-3 font-medium">{t('grades.12')}</th>
                    {PERIODS.map((p) => (
                      <th key={p.key} className="px-2 py-3 text-center font-medium">
                        {t(p.short)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {subjectIds.map((sid) => (
                    <tr key={sid} className="border-b last:border-0" style={{ borderColor: 'var(--color-border)' }}>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{subjectName.get(sid) || '—'}</td>
                      {PERIODS.map((p) => {
                        const v = bySubject.get(sid)?.get(p.key)
                        return (
                          <td key={p.key} className="px-2 py-3 text-center">
                            {v === undefined ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <span
                                className="inline-block min-w-[36px] rounded-md px-2 py-1 text-xs font-bold"
                                style={gradeStyle(v)}
                              >
                                {v}
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
        <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
          {header(t('grades.56'))}
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('grades.57')}
          </div>
        </div>
      </AppShell>
    )
  }

  const selected = assignments.find((a) => a.id === sp.a) ?? assignments[0]
  const period = PERIODS.find((p) => p.key === sp.p) ?? PERIODS[0]

  const { data: students } = await supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('role', 'student')
    .eq('group_id', selected.group_id)

  const sortedStudents = [...(students ?? [])].sort((a, b) =>
    (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '', 'ru')
  )

  const { data: existing } = await supabase
    .from('final_grades')
    .select('student_id, value')
    .eq('subject_id', selected.subject_id)
    .eq('group_id', selected.group_id)
    .eq('academic_year', year)
    .eq('period_type', period.type)
    .eq('period_number', period.number)
  const currentBy = new Map<string, number>()
  for (const e of existing ?? []) currentBy.set(e.student_id, e.value)

  let hasSuggestions = false
  let periodNote = ''
  const sums = new Map<string, { s: number; c: number }>()

  if (period.type !== 'exam') {
    const { data: pr } = await supabase
      .from('academic_periods')
      .select('start_date, end_date')
      .eq('academic_year', year)
      .eq('type', period.type)
      .eq('number', period.number)
      .maybeSingle()

    if (pr) {
      hasSuggestions = true
      periodNote = t('grades.58', { start_date: pr.start_date, end_date: pr.end_date })
      const { data: gr } = await supabase
        .from('grades')
        .select('student_id, value')
        .eq('subject_id', selected.subject_id)
        .eq('group_id', selected.group_id)
        .gte('lesson_date', pr.start_date)
        .lte('lesson_date', pr.end_date)
      for (const g of gr ?? []) {
        const cur = sums.get(g.student_id) || { s: 0, c: 0 }
        cur.s += g.value
        cur.c += 1
        sums.set(g.student_id, cur)
      }
    } else {
      periodNote = t('grades.59')
    }
  } else {
    periodNote = t('grades.60')
  }

  const rows = sortedStudents.map((s) => {
    const agg = sums.get(s.id)
    return {
      id: s.id,
      name: s.full_name || s.email || '—',
      avg: agg ? Math.round(agg.s / agg.c) : null,
      count: agg ? agg.c : 0,
      current: currentBy.has(s.id) ? currentBy.get(s.id)! : null,
    }
  })

  return (
    <AppShell {...shell}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        {header(t('grades.year_label', { y: `${year}/${String(year + 1).slice(2)}` }))}

        <div className="mb-3 flex flex-wrap gap-2">
          {assignments.map((a) => (
            <Chip key={a.id} href={`/grades/finals?a=${a.id}&p=${period.key}`} active={a.id === selected.id}>
              {a.label}
            </Chip>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Chip key={p.key} href={`/grades/finals?a=${selected.id}&p=${p.key}`} active={p.key === period.key}>
              {t(p.label)}
            </Chip>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-500">{periodNote}</p><a href={"/api/export/grades?a=" + selected.id + "&y=" + year} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium" style={{ borderColor: "var(--color-border)" }}><Download size={14} />{t('grades.61')}</a></div>

        <FinalsForm
          key={`${selected.id}-${period.key}`}
          action={saveFinals}
          rows={rows}
          hasSuggestions={hasSuggestions}
          hidden={{
            assignment_id: selected.id,
            year: String(year),
            ptype: period.type,
            pnum: String(period.number),
          }}
        />
      </div>
    </AppShell>
  )
}
