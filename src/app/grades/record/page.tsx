import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { cardStyle } from '@/components/adminStyles'
import { gradeStyle } from '@/lib/thesis'
import { BookOpenCheck, AlertTriangle, CheckCircle2, CalendarClock } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES } from '@/lib/i18n/dict'
import { isNonAcademic } from '@/lib/academicRoles'
import { PrintButton, IssueRetake, RetakeResult, CancelRetake, MakeupButton, type Examiner } from './RecordActions'

// Зачётка (итоговые за семестры), долги и пересдачи, отработки пропусков.
// Данные: final_grades + retakes; списки долгов и отработок — функции academic_debts / makeups_list
// (видимость по ролям проверяет база, миграция 20261113000003_retakes).

type Tab = 'book' | 'debts' | 'makeups'
type Debt = {
  student_id: string; student_name: string | null; group_id: string; group_name: string
  subject_id: string; subject_name: string; academic_year: number; semester: number; value: number
  attempts_used: number; open_retake: string | null; scheduled_at: string | null; room: string | null
  examiner_id: string | null; examiner_name: string | null; can_manage: boolean
}
type Makeup = {
  id: string; student_id: string; student_name: string | null; group_id: string; group_name: string
  subject_id: string; subject_name: string; lesson_date: string; made_up_at: string | null
  makeup_note: string | null; made_up_by_name: string | null; can_manage: boolean
}
type Retake = { subject_id: string; academic_year: number; semester: number; attempt: number; status: string; original_value: number; result_value: number | null; closed_at: string | null }

function Score({ v, passMin }: { v: number | null; passMin: number }) {
  if (v === null) return <span className="text-gray-400">—</span>
  const st = v < passMin ? { background: 'var(--tint-red)', color: '#C41230' } : gradeStyle(v)
  return <span className="inline-block min-w-[38px] rounded-md px-2 py-1 text-center text-xs font-bold" style={st}>{v}</span>
}

export default async function RecordPage({ searchParams }: { searchParams: Promise<{ tab?: string; g?: string; all?: string }> }) {
  const { t, lang } = await getI18n()
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard')

  const role: string = profile.role
  const isViewer = role === 'student' || role === 'parent'
  const targetId: string | null = role === 'student' ? user.id : role === 'parent' ? profile.child_id : null
  const tabs: Tab[] = isViewer ? ['book', 'debts', 'makeups'] : ['debts', 'makeups']
  const tab: Tab = tabs.includes(sp.tab as Tab) ? (sp.tab as Tab) : tabs[0]
  const group = !isViewer && sp.g ? sp.g : null
  const showAll = sp.all === '1'

  const { data: pm } = await supabase.rpc('pass_min')
  const passMin = typeof pm === 'number' ? pm : 50
  const locale = LOCALES[lang]
  const fmtDT = (d: string) => new Date(d).toLocaleString(locale, { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  const fmtD = (d: string) => new Date(d + 'T12:00:00+05:00').toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const semLabel = (y: number, s: number, short = false) => t(short ? 'rc.sem_short' : 'rc.year_sem', { y, y2: y + 1, s })

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const link = (p: Partial<{ tab: Tab; g: string | null; all: boolean }>) => {
    const q = new URLSearchParams()
    const nt = p.tab ?? tab
    q.set('tab', nt)
    const ng = p.g === undefined ? group : p.g
    if (ng) q.set('g', ng)
    if (p.all ?? (showAll && nt === 'makeups')) q.set('all', '1')
    return `/grades/record?${q.toString()}`
  }

  let body: React.ReactNode = null

  if (isViewer && !targetId) {
    body = <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('rc.no_child')}</div>
  } else if (tab === 'book' && targetId) {
    // ---------- зачётка ----------
    const [{ data: fg }, { data: rt }, { data: subs }] = await Promise.all([
      supabase.from('final_grades').select('subject_id, academic_year, period_type, period_number, value').eq('student_id', targetId).in('period_type', ['semester', 'exam']),
      supabase.from('retakes').select('subject_id, academic_year, semester, attempt, status, original_value, result_value, closed_at').eq('student_id', targetId).order('created_at'),
      supabase.from('subjects').select('id, name'),
    ])
    const subj = new Map((subs ?? []).map((s) => [s.id as string, s.name as string]))
    const retakes = (rt ?? []) as Retake[]
    type Row = { subject: string; final: number | null; exam: number | null; retake: Retake | null }
    const sems = new Map<string, { y: number; s: number; rows: Map<string, Row> }>()
    for (const g of fg ?? []) {
      const key = `${g.academic_year}-${g.period_number}`
      if (!sems.has(key)) sems.set(key, { y: g.academic_year, s: g.period_number, rows: new Map() })
      const rows = sems.get(key)!.rows
      const r = rows.get(g.subject_id) ?? { subject: subj.get(g.subject_id) || '—', final: null, exam: null, retake: null }
      if (g.period_type === 'semester') r.final = g.value
      else r.exam = g.value
      r.retake = retakes.find((x) => x.subject_id === g.subject_id && x.academic_year === g.academic_year && x.semester === g.period_number && x.status === 'passed') ?? null
      rows.set(g.subject_id, r)
    }
    const list = [...sems.values()].sort((a, b) => b.y - a.y || b.s - a.s)
    const finals = list.flatMap((x) => [...x.rows.values()].map((r) => r.final)).filter((v): v is number => v !== null)
    const debts = finals.filter((v) => v < passMin).length
    const avg = finals.length ? Math.round((finals.reduce((a, b) => a + b, 0) / finals.length) * 10) / 10 : null

    body = list.length === 0 ? (
      <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('rc.empty_book')}</div>
    ) : (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: t('rc.avg'), value: avg ?? '—' },
            { label: t('rc.subjects_n'), value: finals.length - debts },
            { label: t('rc.debts_n'), value: debts, warn: debts > 0 },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border p-3 sm:p-4" style={cardStyle}>
              <div className="text-xl font-bold sm:text-2xl" style={{ fontFamily: 'var(--font-display)', color: s.warn ? 'var(--color-primary)' : undefined }}>{s.value}</div>
              <p className="mt-0.5 text-[11px] leading-tight text-gray-500 sm:text-xs">{s.label}</p>
            </div>
          ))}
        </div>
        {list.map((sem) => (
          <div key={`${sem.y}-${sem.s}`} className="overflow-hidden rounded-xl border" style={cardStyle}>
            <div className="border-b px-4 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--color-border)' }}>{semLabel(sem.y, sem.s)}</div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  <th className="px-4 py-2 font-normal">{t('rc.subject')}</th>
                  <th className="px-2 py-2 text-center font-normal">{t('rc.exam')}</th>
                  <th className="px-2 py-2 text-center font-normal">{t('rc.final')}</th>
                  <th className="hidden px-4 py-2 font-normal sm:table-cell">{t('rc.status')}</th>
                </tr>
              </thead>
              <tbody>
                {[...sem.rows.values()].sort((a, b) => a.subject.localeCompare(b.subject, locale)).map((r) => {
                  const st = r.final === null ? null : r.final < passMin ? 'debt' : r.retake ? 'retaken' : 'passed'
                  const label = st === 'debt' ? t('rc.debt') : st === 'retaken' ? t('rc.retaken', { a: r.retake!.original_value, b: r.final! }) : st === 'passed' ? t('rc.passed') : ''
                  return (
                    <tr key={r.subject} className="border-t" style={{ borderColor: 'var(--color-border)' }}>
                      <td className="px-4 py-2">
                        {r.subject}
                        {label && <span className="block text-[11px] sm:hidden" style={{ color: st === 'debt' ? 'var(--color-primary)' : '#6B7280' }}>{label}</span>}
                      </td>
                      <td className="px-2 py-2 text-center"><Score v={r.exam} passMin={passMin} /></td>
                      <td className="px-2 py-2 text-center"><Score v={r.final} passMin={passMin} /></td>
                      <td className="hidden px-4 py-2 text-xs sm:table-cell" style={{ color: st === 'debt' ? 'var(--color-primary)' : '#6B7280' }}>{label}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ))}
        <p className="text-xs text-gray-500">{t('rc.pass_min', { n: passMin })}</p>
      </div>
    )
  } else if (tab === 'debts') {
    // ---------- долги и пересдачи ----------
    const { data } = await supabase.rpc('academic_debts', { p_group: group })
    const debts = (data ?? []) as Debt[]
    const manageable = debts.some((d) => d.can_manage)
    let examiners: Examiner[] = []
    if (manageable) {
      const { data: ts } = await supabase.from('profiles').select('id, full_name').eq('role', 'teacher').order('full_name').limit(300)
      examiners = (ts ?? []).map((x) => ({ id: x.id as string, name: (x.full_name as string) || '—' }))
    }
    let history: Retake[] = []
    if (isViewer && targetId) {
      const { data: rt } = await supabase.from('retakes').select('subject_id, academic_year, semester, attempt, status, original_value, result_value, closed_at').eq('student_id', targetId).neq('status', 'assigned').order('closed_at', { ascending: false }).limit(30)
      history = (rt ?? []) as Retake[]
    }
    const { data: subs } = history.length ? await supabase.from('subjects').select('id, name') : { data: [] }
    const subj = new Map((subs ?? []).map((s) => [s.id as string, s.name as string]))
    // группы для фильтра (учебная часть и директор видят все)
    const groupOpts = new Map<string, string>()
    if (!isViewer) {
      if (['admin', 'deputy', 'director'].includes(role)) {
        const { data: gs } = await supabase.from('groups').select('id, name').order('name')
        for (const g of gs ?? []) groupOpts.set(g.id, g.name)
      } else for (const d of debts) groupOpts.set(d.group_id, d.group_name)
    }

    body = (
      <div className="space-y-3">
        <p className="text-xs text-gray-500">{t('rc.debts_hint', { n: passMin })}</p>
        {groupOpts.size > 1 && (
          <div className="flex flex-wrap gap-1.5 print:hidden">
            <Chip href={link({ g: null })} active={!group}>{t('rc.all_groups')}</Chip>
            {[...groupOpts].map(([id, name]) => <Chip key={id} href={link({ g: id })} active={group === id}>{name}</Chip>)}
          </div>
        )}
        {debts.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border p-6 text-sm text-gray-500" style={cardStyle}>
            <CheckCircle2 size={18} style={{ color: '#15803D' }} /> {t('rc.no_debts')}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border" style={cardStyle}>
            {debts.map((d) => {
              const next = d.attempts_used + 1
              return (
                <div key={`${d.student_id}-${d.subject_id}-${d.academic_year}-${d.semester}`} className="flex flex-wrap items-start gap-3 border-b px-4 py-3 last:border-b-0" style={{ borderColor: 'var(--color-border)' }}>
                  <Score v={d.value} passMin={passMin} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {!isViewer && <>{d.student_name || '—'} <span className="font-normal text-gray-500">· {d.group_name}</span><br /></>}
                      {d.subject_name} <span className="text-xs font-normal text-gray-500">· {semLabel(d.academic_year, d.semester, true)}</span>
                    </p>
                    {d.open_retake ? (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs" style={{ color: '#B45309' }}>
                        <CalendarClock size={13} /> {t('rc.assigned')} · {t('rc.attempt', { n: next })}{next === 3 ? ` (${t('rc.commission')})` : ''}
                        {d.scheduled_at && <> · {fmtDT(d.scheduled_at)}</>}
                        {d.room && <> · {t('rc.room')} {d.room}</>}
                        {d.examiner_name && <> · {d.examiner_name}</>}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-gray-500">
                        {d.attempts_used >= 3 ? t('rc.no_attempts') : `${t('rc.not_assigned')} · ${t('rc.attempts_used', { n: d.attempts_used })}`}
                      </p>
                    )}
                  </div>
                  {d.can_manage && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {d.open_retake ? (
                        <>
                          <RetakeResult id={d.open_retake} passMin={passMin} />
                          <CancelRetake id={d.open_retake} />
                        </>
                      ) : d.attempts_used < 3 ? (
                        <IssueRetake studentId={d.student_id} studentName={d.student_name || '—'} subjectId={d.subject_id} subjectName={d.subject_name} year={d.academic_year} sem={d.semester} examiners={examiners} />
                      ) : null}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {history.length > 0 && (
          <div className="rounded-xl border p-4" style={cardStyle}>
            <p className="mb-2 text-sm font-semibold">{t('rc.history')}</p>
            <ul className="space-y-1.5 text-sm">
              {history.map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">{subj.get(h.subject_id) || '—'} <span className="text-xs text-gray-500">· {semLabel(h.academic_year, h.semester, true)} · {t('rc.attempt', { n: h.attempt })}</span></span>
                  <span className="text-xs" style={{ color: h.status === 'passed' ? '#15803D' : h.status === 'failed' ? 'var(--color-primary)' : '#6B7280' }}>
                    {h.status === 'passed' ? t('rc.st_passed') : h.status === 'failed' ? t('rc.st_failed') : t('rc.st_cancelled')}
                    {h.result_value !== null && ` · ${h.original_value} → ${h.result_value}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  } else {
    // ---------- отработки ----------
    const { data } = await supabase.rpc('makeups_list', { p_from: null, p_all: showAll, p_group: group })
    const rows = (data ?? []) as Makeup[]
    const groupOpts = new Map<string, string>()
    if (!isViewer) {
      if (['admin', 'deputy', 'director'].includes(role)) {
        const { data: gs } = await supabase.from('groups').select('id, name').order('name')
        for (const g of gs ?? []) groupOpts.set(g.id, g.name)
      } else for (const r of rows) groupOpts.set(r.group_id, r.group_name)
    }
    body = (
      <div className="space-y-3">
        <p className="text-xs text-gray-500">{t('rc.mk_hint')}</p>
        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          {groupOpts.size > 1 && (
            <>
              <Chip href={link({ g: null })} active={!group}>{t('rc.all_groups')}</Chip>
              {[...groupOpts].map(([id, name]) => <Chip key={id} href={link({ g: id })} active={group === id}>{name}</Chip>)}
            </>
          )}
          <Link href={link({ all: !showAll })} className="ml-auto text-xs underline" style={{ color: 'var(--color-primary)' }}>{showAll ? t('rc.hide_done') : t('rc.show_done')}</Link>
        </div>
        {rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border p-6 text-sm text-gray-500" style={cardStyle}>
            <CheckCircle2 size={18} style={{ color: '#15803D' }} /> {t('rc.no_makeups')}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border" style={cardStyle}>
            {rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0" style={{ borderColor: 'var(--color-border)' }}>
                <span className="w-[86px] shrink-0 text-xs text-gray-500">{fmtD(r.lesson_date)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    {!isViewer && <><b className="font-medium">{r.student_name || '—'}</b> <span className="text-gray-500">· {r.group_name}</span> · </>}
                    {r.subject_name}
                  </p>
                  <p className="text-xs" style={{ color: r.made_up_at ? '#15803D' : 'var(--color-primary)' }}>
                    {r.made_up_at ? `${t('rc.made_up')} · ${fmtDT(r.made_up_at)}${r.made_up_by_name ? ' · ' + t('rc.by', { name: r.made_up_by_name }) : ''}` : t('rc.pending')}
                    {r.makeup_note && <span className="text-gray-500"> — {r.makeup_note}</span>}
                  </p>
                </div>
                {r.can_manage && <MakeupButton id={r.id} done={!!r.made_up_at} />}
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  const tabLabel: Record<Tab, string> = { book: t('rc.tab_book'), debts: t('rc.tab_debts'), makeups: t('rc.tab_makeups') }
  return (
    <AppShell {...shell}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
            {tab === 'debts' ? <AlertTriangle size={22} /> : <BookOpenCheck size={22} />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('rc.title')}</h1>
            <p className="text-sm text-gray-500">{t('rc.hint')}</p>
          </div>
          {tab === 'book' && <PrintButton />}
        </div>
        <div className="mb-4 flex gap-1 overflow-x-auto border-b print:hidden" style={{ borderColor: 'var(--color-border)' }}>
          {tabs.map((x) => (
            <Link key={x} href={link({ tab: x, all: false })} className="whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium"
              style={x === tab ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : { borderColor: 'transparent', color: '#6B7280' }}>
              {tabLabel[x]}
            </Link>
          ))}
        </div>
        {body}
      </div>
    </AppShell>
  )
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium"
      style={active ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
      {children}
    </Link>
  )
}
