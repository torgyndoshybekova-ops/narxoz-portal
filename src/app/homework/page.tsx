import { done, failed } from '@/lib/feedback'
import DateField from '@/components/DateField'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDueShort, isOverdue } from '@/lib/homework'
import { BookOpenCheck, Plus, ChevronRight } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { almatyToday } from '@/lib/dates'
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

async function createHomework(formData: FormData) {
  'use server'
  const assignmentId = String(formData.get('assignment_id') || '')
  const title = String(formData.get('title') || '').trim().slice(0, 200)
  const description = String(formData.get('description') || '').trim().slice(0, 2000)
  const dueDate = String(formData.get('due_date') || '')
  const dueTime = String(formData.get('due_time') || '23:59')
  if (!assignmentId || !title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !/^\d{2}:\d{2}$/.test(dueTime)) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data: ts } = await supabase
    .from('teacher_subjects')
    .select('teacher_id, subject_id, group_id')
    .eq('id', assignmentId)
    .single()
  if (!ts) return

  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin' && ts.teacher_id !== user.id) return

  const dueAt = new Date(`${dueDate}T${dueTime}:00+05:00`).toISOString()
  // срок — дата и время по Алматы; прошедший (в том числе сегодня, но раньше текущего часа) не принимаем
  if (Date.parse(dueAt) <= Date.now()) failed('/homework', 'fb.due_past')

  const { error } = await supabase.from('homework').insert({
    teacher_id: ts.teacher_id,
    subject_id: ts.subject_id,
    group_id: ts.group_id,
    title,
    description: description || null,
    due_at: dueAt,
  })
  if (error) failed('/homework', error.message)

  revalidatePath('/homework')
  done('/homework', 'fb.hw_created')
}

export default async function HomeworkPage({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const { t, lang } = await getI18n()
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
        <BookOpenCheck size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('th.40')}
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
            {header(t('th.41'))}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('grades.54')}
            </div>
          </div>
        </AppShell>
      )
    }

    const { data: target } = await supabase.from('profiles').select('group_id').eq('id', targetId).maybeSingle()
    if (!target?.group_id) {
      return (
        <AppShell {...shell}>
          <div className={wrap}>
            {header(t('th.41'))}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {profile.role === 'student' ? t('hw.no_group_you') : t('hw.no_group_student')}
            </div>
          </div>
        </AppShell>
      )
    }

    const [hwRes, subRes] = await Promise.all([
      supabase
        .from('homework')
        .select('id, title, due_at, subject_id, subjects(name)')
        .eq('group_id', target.group_id)
        .order('due_at', { ascending: false }),
      supabase.from('homework_submissions').select('homework_id, status, grade').eq('student_id', targetId),
    ])

    const homework = hwRes.data ?? []
    const subByHw = new Map<string, { status: string; grade: number | null }>()
    for (const s of subRes.data ?? []) subByHw.set(s.homework_id, { status: s.status, grade: s.grade })

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(t('th.43', { length: homework.length }))}
          {homework.length === 0 ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('th.44')}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {homework.map((h) => {
                const sub = subByHw.get(h.id)
                const overdue = !sub && isOverdue(h.due_at)
                const subjectName = (Array.isArray(h.subjects) ? h.subjects[0] : h.subjects)?.name ?? '—'
                let status = { label: t('th.45'), bg: 'var(--tint-neutral)', color: 'var(--color-ink)' }
                if (overdue) status = { label: t('ev.80'), bg: 'var(--tint-red)', color: '#C41230' }
                if (sub?.status === 'submitted') status = { label: t('th.46'), bg: 'var(--tint-amber)', color: '#B45309' }
                if (sub?.status === 'graded') status = { label: t('th.47', { grade: sub.grade ?? '' }), bg: 'var(--tint-green)', color: '#15803D' }

                return (
                  <Link
                    key={h.id}
                    href={`/homework/${h.id}`}
                    className="flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]"
                    style={cardStyle}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{h.title}</div>
                      <div className="truncate text-xs text-gray-500">
                        {t('hw.subj_due', { subject: subjectName, date: fmtDueShort(h.due_at, lang) })}
                      </div>
                    </div>
                    <span
                      className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                      style={{ background: status.bg, color: status.color }}
                    >
                      {status.label}
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-gray-400" />
                  </Link>
                )
              })}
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
        <div className={wrap}>
          {header(t('th.48'))}
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('grades.57')}
          </div>
        </div>
      </AppShell>
    )
  }

  const selected = assignments.find((a) => a.id === sp.a) ?? assignments[0]

  const { data: homework } = await supabase
    .from('homework')
    .select('id, title, due_at')
    .eq('subject_id', selected.subject_id)
    .eq('group_id', selected.group_id)
    .order('due_at', { ascending: false })

  const { count: studentCount } = await supabase
    .from('profiles')
    .select('*', { count: 'exact', head: true })
    .eq('role', 'student')
    .eq('group_id', selected.group_id)

  const hwIds = (homework ?? []).map((h) => h.id)
  const submissionCounts = new Map<string, number>()
  if (hwIds.length > 0) {
    const { data: subs } = await supabase.from('homework_submissions').select('homework_id').in('homework_id', hwIds)
    for (const s of subs ?? []) submissionCounts.set(s.homework_id, (submissionCounts.get(s.homework_id) ?? 0) + 1)
  }

  return (
    <AppShell {...shell}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        {header(t('th.48'))}

        <div className="mb-4 flex flex-wrap gap-2">
          {assignments.map((a) => (
            <Chip key={a.id} href={`/homework?a=${a.id}`} active={a.id === selected.id}>
              {a.label}
            </Chip>
          ))}
        </div>

        <details className="mb-6 rounded-xl border" style={cardStyle}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <Plus size={16} style={{ color: 'var(--color-primary)' }} />
            {t('th.49')}
          </summary>
          <form
            action={createHomework}
            className="flex flex-col gap-3 border-t p-4"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <input type="hidden" name="assignment_id" value={selected.id} />
            <input
              name="title"
              required
              maxLength={200}
              placeholder={t('th.50')}
              className={inputClass + ' min-h-[44px]'}
              style={inputStyle}
            />
            <textarea
              name="description"
              rows={3}
              maxLength={2000}
              placeholder={t('msg.83')}
              className={inputClass}
              style={inputStyle}
            />
            <div className="grid grid-cols-2 gap-3">
              <DateField
                name="due_date"
                required
                min={almatyToday()}
                defaultValue={almatyToday()}
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              />
              <input
                type="time"
                name="due_time"
                defaultValue="23:59"
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              />
            </div>
            <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
              {t('th.51')}
            </button>
          </form>
        </details>

        {(homework ?? []).length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('th.52')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {(homework ?? []).map((h) => {
              const done = submissionCounts.get(h.id) ?? 0
              const overdue = isOverdue(h.due_at)
              return (
                <Link
                  key={h.id}
                  href={`/homework/${h.id}`}
                  className="flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]"
                  style={cardStyle}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{h.title}</div>
                    <div className="truncate text-xs text-gray-500">
                      {t('hw.due_x', { date: fmtDueShort(h.due_at, lang) })}
                      {overdue ? t('th.53') : ''}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{ background: 'var(--tint-neutral)', color: 'var(--color-ink)' }}
                  >
                    {t('hw.submitted_of', { done, total: studentCount ?? 0 })}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-gray-400" />
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
