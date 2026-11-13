import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { cardStyle } from '@/components/adminStyles'
import { fmtDateTime } from '@/lib/guardTime'
import { fmtDate, gradeStyle } from '@/lib/thesis'
import { History as HistoryIcon } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { isNonAcademic } from '@/lib/academicRoles'

type HistoryRow = {
  id: string
  student_id: string
  subject_id: string
  group_id: string
  lesson_date: string | null
  old_value: number | null
  new_value: number | null
  action: string
  reason?: string | null
  changed_by: string | null
  changed_at: string
}

function Badge({ v }: { v: number }) {
  return (
    <span
      className="inline-block min-w-[36px] rounded-md px-2 py-1 text-center text-xs font-bold"
      style={gradeStyle(v)}
    >
      {v}
    </span>
  )
}

async function Change({ r }: { r: HistoryRow }) {
  const { t, lang } = await getI18n()
  if (r.action === 'insert' && r.new_value !== null) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">{t('grades.62')}</span>
        <Badge v={r.new_value} />
      </div>
    )
  }
  if (r.action === 'update' && r.old_value !== null && r.new_value !== null) {
    return (
      <div className="flex items-center gap-2">
        <Badge v={r.old_value} />
        <span className="text-gray-400">→</span>
        <Badge v={r.new_value} />
      </div>
    )
  }
  if (r.action === 'delete' && r.old_value !== null) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs" style={{ color: '#C41230' }}>{t('grades.63')}</span>
        <span className="opacity-60 line-through">
          <Badge v={r.old_value} />
        </span>
      </div>
    )
  }
  return null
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

export default async function GradeHistoryPage({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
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
  const isViewer = profile.role === 'student' || profile.role === 'parent'

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
      >
        <HistoryIcon size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('grades.64')}
        </h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
    </div>
  )

  const empty = (text: string, sub: string) => (
    <AppShell {...shell}>
      <div className={wrap}>
        {header(sub)}
        <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
          {text}
        </div>
      </div>
    </AppShell>
  )

  const subjectsRes = await supabase.from('subjects').select('id, name')
  const subjectName = new Map<string, string>()
  for (const s of subjectsRes.data ?? []) subjectName.set(s.id, s.name)

  let rows: HistoryRow[] = []
  let chips: React.ReactNode = null
  let subtitle = t('grades.65')

  if (isViewer) {
    const targetId = profile.role === 'student' ? user.id : profile.child_id
    if (!targetId) return empty(t('grades.54'), subtitle)
    const { data } = await supabase
      .from('grade_history')
      .select('*')
      .eq('student_id', targetId)
      .order('changed_at', { ascending: false })
      .limit(100)
    rows = (data ?? []) as HistoryRow[]
  } else {
    let q = supabase.from('teacher_subjects').select('id, teacher_id, subject_id, group_id')
    if (profile.role === 'teacher') q = q.eq('teacher_id', user.id)
    const [assignRes, groupsRes] = await Promise.all([q, supabase.from('groups').select('id, name')])
    const groupName = new Map<string, string>()
    for (const g of groupsRes.data ?? []) groupName.set(g.id, g.name)

    const assignments = (assignRes.data ?? [])
      .map((a) => ({ ...a, label: `${subjectName.get(a.subject_id) || '?'} · ${groupName.get(a.group_id) || '?'}` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'))

    if (assignments.length === 0) return empty(t('grades.57'), subtitle)

    const selected = assignments.find((a) => a.id === sp.a) ?? assignments[0]
    subtitle = selected.label
    chips = (
      <div className="mb-4 flex flex-wrap gap-2">
        {assignments.map((a) => (
          <Chip key={a.id} href={`/grades/history?a=${a.id}`} active={a.id === selected.id}>
            {a.label}
          </Chip>
        ))}
      </div>
    )

    const { data } = await supabase
      .from('grade_history')
      .select('*')
      .eq('subject_id', selected.subject_id)
      .eq('group_id', selected.group_id)
      .order('changed_at', { ascending: false })
      .limit(100)
    rows = (data ?? []) as HistoryRow[]
  }

  const ids = Array.from(
    new Set(rows.flatMap((r) => [r.student_id, r.changed_by].filter((x): x is string => !!x)))
  )
  const people = new Map<string, string>()
  if (ids.length) {
    const { data: ps } = await supabase.from('profiles').select('id, full_name, email').in('id', ids)
    for (const p of ps ?? []) people.set(p.id, p.full_name || p.email || '—')
  }

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {header(subtitle)}
        {chips}
        {rows.length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('grades.66')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border p-4" style={cardStyle}>
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {isViewer ? subjectName.get(r.subject_id) || '—' : people.get(r.student_id) || '—'}
                    </div>
                    <div className="text-xs text-gray-500">
                      {isViewer ? '' : ''}
                      {r.lesson_date ? t('grades.lesson_on', { date: fmtDate(r.lesson_date) }) : t('grades.67')}
                    </div>
                  </div>
                  <Change r={r} />
                </div>
                {r.reason && (
                  <p className="mb-1.5 rounded-md px-2.5 py-1.5 text-xs" style={{ background: 'var(--tint-amber)', color: '#92400E' }}>
                    {t('gk.reason_label')}: {r.reason}
                  </p>
                )}
                <div className="text-xs text-gray-500">
                  {r.changed_by ? people.get(r.changed_by) || '—' : '—'} · {fmtDateTime(r.changed_at, lang)}
                </div>
              </div>
            ))}
            {rows.length >= 100 && (
              <p className="text-center text-xs text-gray-500">{t('grades.68')}</p>
            )}
          </div>
        )}
      </div>
    </AppShell>
  )
}
