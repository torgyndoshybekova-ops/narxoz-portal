import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDueShort, isOverdue } from '@/lib/homework'
import { BookOpenCheck, Plus, ChevronRight } from 'lucide-react'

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
  if (!assignmentId || !title || !dueDate) return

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

  await supabase.from('homework').insert({
    teacher_id: ts.teacher_id,
    subject_id: ts.subject_id,
    group_id: ts.group_id,
    title,
    description: description || null,
    due_at: dueAt,
  })

  revalidatePath('/homework')
}

export default async function HomeworkPage({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role === 'guard') redirect('/dashboard')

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
          Домашние задания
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
            {header('Список заданий')}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              Ребёнок не привязан к вашему профилю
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
            {header('Список заданий')}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {profile.role === 'student' ? 'Вы' : 'Студент'} пока не привязаны к группе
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
          {header(`${homework.length} заданий`)}
          {homework.length === 0 ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              Заданий пока нет
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {homework.map((h) => {
                const sub = subByHw.get(h.id)
                const overdue = !sub && isOverdue(h.due_at)
                const subjectName = (Array.isArray(h.subjects) ? h.subjects[0] : h.subjects)?.name ?? '—'
                let status = { label: 'Не сдано', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' }
                if (overdue) status = { label: 'Просрочено', bg: 'var(--tint-red)', color: '#C41230' }
                if (sub?.status === 'submitted') status = { label: 'На проверке', bg: 'var(--tint-amber)', color: '#B45309' }
                if (sub?.status === 'graded') status = { label: `Оценка ${sub.grade}`, bg: 'var(--tint-green)', color: '#15803D' }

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
                        {subjectName} · до {fmtDueShort(h.due_at)}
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
          {header('Создание и проверка заданий')}
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            Вам пока не назначены предметы и группы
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
        {header('Создание и проверка заданий')}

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
            Новое задание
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
              placeholder="Тема задания"
              className={inputClass + ' min-h-[44px]'}
              style={inputStyle}
            />
            <textarea
              name="description"
              rows={3}
              maxLength={2000}
              placeholder="Описание (необязательно)"
              className={inputClass}
              style={inputStyle}
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                name="due_date"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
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
              Создать задание
            </button>
          </form>
        </details>

        {(homework ?? []).length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            Заданий по этому предмету и группе пока нет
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
                      До {fmtDueShort(h.due_at)}
                      {overdue ? ' · срок истёк' : ''}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{ background: 'var(--tint-neutral)', color: 'var(--color-ink)' }}
                  >
                    {done} / {studentCount ?? 0} сдали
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
