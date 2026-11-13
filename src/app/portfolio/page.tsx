import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { cardStyle } from '@/components/adminStyles'
import { gradeStyle } from '@/lib/thesis'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES } from '@/lib/i18n/dict'
import { isNonAcademic } from '@/lib/academicRoles'
import { Award, GraduationCap, Sparkles, Trophy, BookText, CalendarCheck, Bot, Star } from 'lucide-react'
import PortfolioItems, { PdfButton, type Item } from './PortfolioItems'

// Портфолио выпускника: автоматическая часть — portfolio_summary() (доступ проверяет база),
// свои достижения — portfolio_items. Студент — своё, родитель — ребёнка, куратор и администрация — по ?student=.

type Summary = {
  student: { name: string | null; group: string | null; avatar: string | null } | null
  gpa: number | null; finals: number; debts: number; excellent: number; attendance: number | null
  by_year: { year: number; avg: number; n: number }[]
  top: { subject: string; value: number }[]
  course_works: { title: string; subject: string | null; grade: number | null; year: number; status: string }[]
  thesis: { title: string; grade: number | null; status: string; year: number } | null
  events: { count: number; points: number; list: { title: string; kind: string | null; date: string; points: number }[] }
  praises: { count: number; list: { kind: string; comment: string | null; from: string | null; date: string }[] }
  ai: { done: number; avg: number | null }
}

function Score({ v }: { v: number | null }) {
  if (v === null || v === undefined) return <span className="text-gray-400">—</span>
  return <span className="inline-block min-w-[38px] rounded-md px-2 py-0.5 text-center text-xs font-bold" style={gradeStyle(v)}>{v}</span>
}

function Section({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid rounded-xl border p-4 sm:p-5" style={cardStyle}>
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><Icon size={17} style={{ color: 'var(--color-primary)' }} /> {title}</h2>
      {children}
    </section>
  )
}

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ student?: string; g?: string }> }) {
  const { t, lang } = await getI18n()
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard')

  const role: string = profile.role
  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8'
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const target: string | null =
    role === 'student' ? user.id : role === 'parent' ? profile.child_id : sp.student && uuid.test(sp.student) ? sp.student : null

  const header = (
    <div className="mb-5 flex flex-wrap items-center gap-3 print:hidden">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
        <Award size={22} />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('pf.title')}</h1>
        <p className="text-sm text-gray-500">{t('pf.hint')}</p>
      </div>
      {target && <PdfButton />}
    </div>
  )

  // куратор и администрация без выбранного студента — список студентов
  if (!target) {
    if (role === 'parent') {
      return <AppShell {...shell}><div className={wrap}>{header}<p className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('pf.no_child')}</p></div></AppShell>
    }
    const staff = ['admin', 'deputy', 'educator', 'director'].includes(role)
    const { data: groups } = staff
      ? await supabase.from('groups').select('id, name').order('name')
      : await supabase.from('groups').select('id, name').eq('homeroom_teacher_id', user.id).order('name')
    const gid = (groups ?? []).find((g) => g.id === sp.g)?.id ?? groups?.[0]?.id ?? null
    const { data: students } = gid
      ? await supabase.from('profiles').select('id, full_name, email, avatar_url').eq('role', 'student').eq('group_id', gid).order('full_name')
      : { data: [] }
    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header}
          <p className="mb-3 text-sm text-gray-500">{t('pf.pick')}</p>
          {(groups ?? []).length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(groups ?? []).map((g) => (
                <Link key={g.id} href={`/portfolio?g=${g.id}`} className="rounded-full border px-3 py-1 text-xs font-medium"
                  style={g.id === gid ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                  {g.name}
                </Link>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {(students ?? []).map((s) => (
              <Link key={s.id} href={`/portfolio?student=${s.id}`} className="flex items-center gap-3 rounded-xl border px-3 py-2.5 hover:bg-black/5" style={cardStyle}>
                <Avatar name={s.full_name || s.email} role="student" avatarUrl={s.avatar_url} size={36} userId={s.id} />
                <span className="truncate text-sm font-medium">{s.full_name || s.email}</span>
              </Link>
            ))}
          </div>
        </div>
      </AppShell>
    )
  }

  const [{ data: sum, error }, { data: rawItems }, { data: canVerify }] = await Promise.all([
    supabase.rpc('portfolio_summary', { p_student: target }),
    supabase.from('portfolio_items').select('*').eq('student_id', target).order('issued_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }),
    supabase.rpc('portfolio_can_verify', { p_student: target }),
  ])
  if (error || !sum) {
    return <AppShell {...shell}><div className={wrap}>{header}<p className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('pf.no_access')}</p></div></AppShell>
  }
  const s = sum as Summary
  const items = (rawItems ?? []) as Item[]
  // файлы сертификатов — закрытый бакет, временные ссылки на час
  const paths = items.map((i) => i.file_path).filter((p): p is string => !!p)
  const { data: signed } = paths.length ? await supabase.storage.from('portfolio').createSignedUrls(paths, 3600) : { data: [] }
  const urlOf = Object.fromEntries((signed ?? []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]))

  const locale = LOCALES[lang]
  const fmtD = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00+05:00' : d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const tiles = [
    { label: t('pf.gpa'), value: s.gpa ?? '—' },
    { label: t('pf.finals'), value: s.finals },
    { label: t('pf.excellent'), value: s.excellent },
    { label: t('pf.attendance'), value: s.attendance === null ? '—' : `${s.attendance}%` },
  ]

  return (
    <AppShell {...shell}>
      <div className={`${wrap} print:max-w-none print:p-0`}>
        {header}

        {/* шапка резюме — видна и в PDF */}
        <div className="mb-4 flex items-center gap-4 rounded-xl border p-4 sm:p-5" style={cardStyle}>
          <Avatar name={s.student?.name || '—'} role="student" avatarUrl={s.student?.avatar ?? null} size={64} userId={target} />
          <div className="min-w-0">
            <p className="text-xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{s.student?.name || '—'}</p>
            <p className="text-sm text-gray-500">{s.student?.group ? `${t('rc.student')} · ${s.student.group}` : t('rc.student')}</p>
            <p className="mt-1 hidden text-xs text-gray-400 print:block">{t('pf.generated')} · {fmtD(new Date().toISOString())}</p>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {tiles.map((x) => (
            <div key={x.label} className="rounded-xl border p-3 sm:p-4" style={cardStyle}>
              <div className="text-xl font-bold sm:text-2xl" style={{ fontFamily: 'var(--font-display)' }}>{x.value}</div>
              <p className="mt-0.5 text-[11px] leading-tight text-gray-500 sm:text-xs">{x.label}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
          <Section icon={GraduationCap} title={t('pf.study')}>
            {s.top.length > 0 && (
              <>
                <p className="mb-1.5 text-xs font-medium text-gray-500">{t('pf.top')}</p>
                <ul className="mb-3 space-y-1.5">
                  {s.top.map((x) => <li key={x.subject} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{x.subject}</span><Score v={x.value} /></li>)}
                </ul>
              </>
            )}
            {s.by_year.length > 0 && (
              <>
                <p className="mb-1.5 text-xs font-medium text-gray-500">{t('pf.by_year')}</p>
                <ul className="space-y-1.5">
                  {s.by_year.map((y) => <li key={y.year} className="flex items-center justify-between gap-2 text-sm"><span>{t('pf.year', { y: y.year, y2: y.year + 1 })}</span><Score v={Math.round(Number(y.avg))} /></li>)}
                </ul>
              </>
            )}
            {s.top.length === 0 && <p className="text-sm text-gray-500">{t('rc.empty_book')}</p>}
          </Section>

          <Section icon={BookText} title={t('pf.works')}>
            {s.course_works.length === 0 && !s.thesis ? (
              <p className="text-sm text-gray-500">{t('pf.no_works')}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {s.thesis && (
                  <li className="flex items-start justify-between gap-2">
                    <span className="min-w-0"><span className="block text-xs text-gray-500">{t('pf.thesis')}</span>{s.thesis.title}</span>
                    <Score v={s.thesis.grade} />
                  </li>
                )}
                {s.course_works.map((c, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    <span className="min-w-0"><span className="block text-xs text-gray-500">{c.subject ?? ''} · {t('pf.year', { y: c.year, y2: c.year + 1 })}</span>{c.title}</span>
                    <Score v={c.grade} />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={Trophy} title={t('pf.activity')}>
            <div className="mb-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: CalendarCheck, v: s.events.count, l: t('pf.events') },
                { icon: Star, v: s.events.points, l: t('pf.points') },
                { icon: Sparkles, v: s.praises.count, l: t('pf.praises') },
                { icon: Bot, v: s.ai.done, l: t('pf.ai') },
              ].map((x) => (
                <div key={x.l} className="rounded-lg px-2 py-2" style={{ background: 'var(--color-bg)' }}>
                  <div className="text-lg font-bold">{x.v}</div>
                  <p className="text-[11px] leading-tight text-gray-500">{x.l}</p>
                </div>
              ))}
            </div>
            {s.events.list.length > 0 && (
              <>
                <p className="mb-1.5 text-xs font-medium text-gray-500">{t('pf.recent_events')}</p>
                <ul className="space-y-1 text-sm">
                  {s.events.list.slice(0, 6).map((e, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <span className="truncate">{e.title}</span>
                      <span className="shrink-0 text-xs text-gray-500">{fmtD(e.date)}{e.points ? ` · +${e.points}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section icon={Sparkles} title={t('pf.recent_praises')}>
            {s.praises.list.length === 0 ? (
              <p className="text-sm text-gray-500">—</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {s.praises.list.map((p, i) => (
                  <li key={i}>
                    {p.comment ? <p>«{p.comment}»</p> : null}
                    <p className="text-xs text-gray-500">{p.from || '—'} · {fmtD(p.date)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="mt-4">
          <PortfolioItems items={items} urls={urlOf} canEdit={target === user.id} canVerify={!!canVerify} studentId={target} />
        </div>
      </div>
    </AppShell>
  )
}
