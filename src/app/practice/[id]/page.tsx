import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { cardStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { isNonAcademic } from '@/lib/academicRoles'
import { LOCALES, type Key } from '@/lib/i18n/dict'
import { ArrowLeft, Building2, CalendarDays, UserRound } from 'lucide-react'
import { PlanEditor, Diary, ResultBox, PrintButton, type Session, type Entry, type Result } from './PracticeParts'

// Одна практика: план (меняет руководитель), дневник выбранного студента, итог и печатная форма.
// Права целиком в базе: practice_can_manage / practice_can_view_student + триггеры.

export default async function PracticePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }> }) {
  const { t, lang } = await getI18n()
  const { id } = await params
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard')
  const role: string = profile.role
  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8 print:max-w-none print:p-0'

  const { data: p } = await supabase
    .from('practices')
    .select('*, groups(name), supervisor:profiles!practices_supervisor_id_fkey(full_name)')
    .eq('id', id).maybeSingle()
  if (!p) {
    return <AppShell {...shell}><div className={wrap}><p className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('pr.no_access')}</p></div></AppShell>
  }
  const group = (Array.isArray(p.groups) ? p.groups[0] : p.groups) as { name: string } | null
  const sup = (Array.isArray(p.supervisor) ? p.supervisor[0] : p.supervisor) as { full_name: string | null } | null

  const [{ data: manage }, { data: sessions }] = await Promise.all([
    supabase.rpc('practice_can_manage', { p_practice: id }),
    supabase.from('practice_sessions').select('*').eq('practice_id', id).order('on_date').order('start_time', { nullsFirst: true }),
  ])
  const canManage = !!manage

  // чей дневник показываем
  const isStudent = role === 'student'
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  let students: { id: string; full_name: string | null; email: string; avatar_url: string | null }[] = []
  if (!isStudent && role !== 'parent') {
    const { data } = await supabase.from('profiles').select('id, full_name, email, avatar_url').eq('role', 'student').eq('group_id', p.group_id).order('full_name')
    students = data ?? []
  }
  const target: string | null = isStudent ? user.id : role === 'parent' ? profile.child_id
    : sp.s && uuid.test(sp.s) && students.some((s) => s.id === sp.s) ? sp.s : null

  const [{ data: entries }, { data: results }] = await Promise.all([
    target
      ? supabase.from('practice_entries').select('*').eq('practice_id', id).eq('student_id', target).order('on_date')
      : Promise.resolve({ data: [] as Entry[] }),
    supabase.from('practice_results').select('*').eq('practice_id', id),
  ])
  // счётчик записей по студентам — для списка у руководителя
  const counts: Record<string, number> = {}
  if (!isStudent && role !== 'parent') {
    const { data } = await supabase.from('practice_entries').select('student_id').eq('practice_id', id)
    for (const r of data ?? []) counts[r.student_id] = (counts[r.student_id] ?? 0) + 1
  }
  const resOf = Object.fromEntries((results ?? []).map((r) => [r.student_id, r as Result]))
  const targetName = target ? (isStudent ? profile.full_name : students.find((s) => s.id === target)?.full_name) ?? '' : ''
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const locale = LOCALES[lang]

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        <Link href="/practice" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:underline print:hidden"><ArrowLeft size={15} /> {t('pr.title')}</Link>

        <section className="mb-4 rounded-xl border p-4 sm:p-5" style={cardStyle}>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t(`pr.k_${p.kind}` as Key)} · {group?.name ?? ''}</p>
              <h1 className="text-xl font-bold leading-tight sm:text-2xl" style={{ fontFamily: 'var(--font-display)' }}>{p.title}</h1>
              {targetName && <p className="mt-1 hidden text-sm print:block">{t('pr.sign_student')}: <b>{targetName}</b></p>}
            </div>
            {target && <PrintButton />}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} /> {p.starts_on} — {p.ends_on}</span>
            {p.company && <span className="inline-flex items-center gap-1.5"><Building2 size={14} /> {p.company}</span>}
            {sup?.full_name && <span className="inline-flex items-center gap-1.5"><UserRound size={14} /> {t('pr.supervisor')}: {sup.full_name}</span>}
          </div>
          {p.description && <p className="mt-3 whitespace-pre-line text-sm">{p.description}</p>}
        </section>

        <PlanEditor practiceId={id} sessions={(sessions ?? []) as Session[]} canManage={canManage} startsOn={p.starts_on} endsOn={p.ends_on} locale={locale} />

        {!isStudent && role !== 'parent' && (
          <section className="mb-4 rounded-xl border p-4 sm:p-5 print:hidden" style={cardStyle}>
            <h2 className="mb-2 font-semibold">{t('pr.students')}</h2>
            {!target && <p className="mb-2 text-xs text-gray-500">{t('pr.pick_student')}</p>}
            <div className="grid gap-1.5 sm:grid-cols-2">
              {students.map((s) => {
                const r = resOf[s.id]
                return (
                  <Link key={s.id} href={`/practice/${id}?s=${s.id}`} scroll={false}
                    className="flex items-center gap-2.5 rounded-lg border px-2.5 py-2 hover:bg-black/5"
                    style={{ borderColor: s.id === target ? 'var(--color-primary)' : 'var(--color-border)' }}>
                    <Avatar name={s.full_name || s.email} role="student" avatarUrl={s.avatar_url} size={30} userId={s.id} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.full_name || s.email}</span>
                      <span className="text-[11px] text-gray-500">{t('pr.entries_n', { n: counts[s.id] ?? 0 })}</span>
                    </span>
                    {r && <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={r.passed ? { color: '#15803d', background: '#15803d1a' } : { color: '#b91c1c', background: '#b91c1c1a' }}>
                      {p.result_type === 'grade' && r.score !== null ? r.score : r.passed ? t('pr.passed') : t('pr.failed')}
                    </span>}
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        {target && (
          <>
            <Diary key={`d-${target}`} practiceId={id} entries={(entries ?? []) as Entry[]} sessions={(sessions ?? []) as Session[]}
              canWrite={isStudent && !resOf[target] && today >= p.starts_on} canNote={canManage} locked={!!resOf[target]}
              startsOn={p.starts_on} endsOn={p.ends_on} today={today} locale={locale} />
            <ResultBox key={`r-${target}`} practiceId={id} studentId={target} result={resOf[target] ?? null} resultType={p.result_type} canManage={canManage} />

            {/* подписи — только в печатной версии; руководитель от предприятия аккаунта не имеет */}
            <div className="mt-8 hidden grid-cols-3 gap-6 text-xs print:grid">
              {[t('pr.sign_student'), t('pr.sign_college'), t('pr.sign_company')].map((l, i) => (
                <div key={l}>
                  <p className="font-medium">{l}</p>
                  <div className="mt-8 border-b border-black" />
                  <p className="mt-1 text-gray-500">{t('pr.sign_hint')}{i === 2 ? `   ${t('pr.stamp')}` : ''}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
