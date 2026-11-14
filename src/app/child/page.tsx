import { academicWeek, runsOn } from '@/lib/weekParity'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import GradeBadge from '@/components/GradeBadge'
import { isGradeKind, kindName, kindShort } from '@/lib/gradeKinds'
import PraiseCard from '@/components/PraiseCard'
import CollegeFooter from '@/components/CollegeFooter'
import { getI18n } from '@/lib/i18n/server'
import { lessonNumber } from '@/lib/bells'
import { one, type One } from '@/lib/health'
import {
  MessageCircle, MessageSquare, TrendingUp, TrendingDown, Minus, ClipboardCheck, BookOpenCheck, GraduationCap,
  CalendarDays, Award, Sparkles, Lightbulb, Info, FileHeart, ChevronRight, Clock, MapPin,
} from 'lucide-react'

// Родитель: всё о ребёнке на одной странице — понятно и без лишних разделов.
// Подробные страницы (оценки, посещаемость, задания, итоговые) открываются ссылками «подробнее».
// Все данные читаются под правами родителя (RLS отдаёт только его ребёнка).

const DAY = 86400_000
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
// день по Алматы (UTC+5)
// «сейчас» — отдельной функцией: страница серверная и рисуется на каждый запрос заново
const nowMs = () => Date.now()
const almaty = (ms = nowMs()) => new Date(ms + 5 * 3600_000)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const dm = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)}`

type Grade = { value: number; lesson_date: string; created_at: string; subject_id: string; kind?: string | null; subjects: One<{ name: string }> }
type Att = { status: string; lesson_date: string; subject_id: string; subjects: One<{ name: string }> }
type Hw = { id: string; title: string; due_at: string; subject_id: string; subjects: One<{ name: string }> }
type Sub = { homework_id: string; status: string; grade: number | null }
type Lesson = { start_time: string; end_time: string; room: string | null; day_of_week: number; week_type?: string | null; teacher_subjects: One<{ subjects: One<{ name: string }> }> }

function Card({ icon: Icon, title, href, more, children }: { icon: typeof Award; title: string; href?: string; more?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border p-4 sm:p-5" style={surface}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><Icon size={17} style={{ color: 'var(--color-primary)' }} /> {title}</h2>
        {href && more && (
          <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
            {more} <ChevronRight size={15} />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

export default async function ChildPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url, child_id').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'parent') redirect('/dashboard')
  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }

  const childId: string | null = profile.child_id
  const { data: kid } = childId
    ? await supabase.from('profiles').select('id, full_name, email, avatar_url, group_id, groups!profiles_group_id_fkey(name, homeroom_teacher_id)').eq('id', childId).maybeSingle()
    : { data: null }
  if (!childId || !kid) {
    return (
      <AppShell {...shell}>
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          <h1 className="mb-4 font-display text-2xl font-bold">{t('ch.title')}</h1>
          <div className="rounded-2xl border p-6 text-sm text-gray-600" style={surface}>{t('ch.no_child')}</div>
        </div>
      </AppShell>
    )
  }
  const group = one(kid.groups as One<{ name: string; homeroom_teacher_id: string | null }>)
  const groupId: string | null = kid.group_id

  const now = nowMs()
  const d30 = ymd(almaty(now - 30 * DAY))
  const d60 = ymd(almaty(now - 60 * DAY))
  const d7 = ymd(almaty(now - 7 * DAY))
  const year = (() => { const a = almaty(); return a.getUTCMonth() >= 8 ? a.getUTCFullYear() : a.getUTCFullYear() - 1 })()

  // всё разом, а не по очереди
  const [gradesRes, attRes, hwRes, subsRes, lessonsRes, finalsRes, praiseRes, curatorRes, teachersRes] = await Promise.all([
    supabase.from('grades').select('value, lesson_date, created_at, subject_id, kind, subjects(name)').eq('student_id', childId).gte('lesson_date', d60).order('lesson_date', { ascending: false }),
    supabase.from('attendance').select('status, lesson_date, subject_id, subjects(name)').eq('student_id', childId).gte('lesson_date', d30).order('lesson_date', { ascending: false }),
    groupId
      ? supabase.from('homework').select('id, title, due_at, subject_id, subjects(name)').eq('group_id', groupId).gte('due_at', new Date(now - 14 * DAY).toISOString()).lte('due_at', new Date(now + 10 * DAY).toISOString()).order('due_at')
      : Promise.resolve({ data: [] as Hw[] }),
    supabase.from('homework_submissions').select('homework_id, status, grade').eq('student_id', childId),
    groupId
      ? supabase.from('lessons').select('start_time, end_time, room, day_of_week, week_type, teacher_subjects!inner(group_id, subjects(name))').eq('teacher_subjects.group_id', groupId).order('start_time')
      : Promise.resolve({ data: [] as Lesson[] }),
    supabase.from('final_grades').select('subject_id, period_type, period_number, value, subjects(name)').eq('student_id', childId).eq('academic_year', year),
    supabase.from('praises').select('id, kind, comment, created_at, profiles!praises_sender_id_fkey(full_name, email)').eq('student_id', childId).order('created_at', { ascending: false }).limit(3),
    group?.homeroom_teacher_id ? supabase.from('profiles').select('id, full_name').eq('id', group.homeroom_teacher_id).maybeSingle() : Promise.resolve({ data: null }),
    groupId
      ? supabase.from('teacher_subjects').select('teacher_id, subjects(name), profiles!teacher_subjects_teacher_id_fkey(full_name)').eq('group_id', groupId)
      : Promise.resolve({ data: [] }),
  ])
  const grades = (gradesRes.data || []) as unknown as Grade[]
  const att = (attRes.data || []) as unknown as Att[]
  const hws = (hwRes.data || []) as unknown as Hw[]
  const subs = new Map(((subsRes.data || []) as Sub[]).map((s) => [s.homework_id, s]))
  const lessons = (lessonsRes.data || []) as unknown as Lesson[]
  const finals = (finalsRes.data || []) as unknown as { subject_id: string; period_type: string; period_number: number; value: number; subjects: One<{ name: string }> }[]
  const curator = curatorRes.data as { id: string; full_name: string | null } | null
  const name = (o: One<{ name: string }>) => one(o)?.name || '—'

  // --- сводка: средний балл и тренд, посещаемость, долги ---
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
  const g30 = grades.filter((g) => g.lesson_date >= d30).map((g) => Number(g.value))
  const gPrev = grades.filter((g) => g.lesson_date < d30).map((g) => Number(g.value))
  const avg30 = avg(g30)
  const avgPrev = avg(gPrev)
  const trend = avg30 === null || avgPrev === null ? null : avg30 - avgPrev
  const attCounts = { present: 0, late: 0, absent: 0, excused: 0 } as Record<string, number>
  for (const a of att) attCounts[a.status] = (attCounts[a.status] || 0) + 1
  const attTotal = att.length
  const attPct = attTotal ? Math.round(((attCounts.present + attCounts.late + attCounts.excused) / attTotal) * 100) : null
  const overdue = hws.filter((h) => new Date(h.due_at).getTime() < now && !subs.has(h.id))
  const upcoming = hws.filter((h) => new Date(h.due_at).getTime() >= now)

  // --- «О чём спросить сегодня»: до 4 подсказок по свежим событиям ---
  const asks: { tone: 'good' | 'warn' | 'bad'; text: string }[] = []
  const recent = grades.filter((g) => g.lesson_date >= d7)
  const low = recent.find((g) => Number(g.value) < 60)
  if (low) asks.push({ tone: 'bad', text: t('ch.ask_low', { s: name(low.subjects), v: Number(low.value), d: dm(low.lesson_date) }) })
  for (const h of overdue.slice(0, 1)) asks.push({ tone: 'bad', text: t('ch.ask_overdue', { t: h.title, s: name(h.subjects), d: dm(ymd(almaty(new Date(h.due_at).getTime()))) }) })
  const abs = att.find((a) => a.lesson_date >= d7 && a.status === 'absent')
  if (abs) asks.push({ tone: 'warn', text: t('ch.ask_absent', { s: name(abs.subjects), d: dm(abs.lesson_date) }) })
  else {
    const late = att.find((a) => a.lesson_date >= d7 && a.status === 'late')
    if (late) asks.push({ tone: 'warn', text: t('ch.ask_late', { s: name(late.subjects), d: dm(late.lesson_date) }) })
  }
  const soon = upcoming.find((h) => !subs.has(h.id) && new Date(h.due_at).getTime() - now < 2 * DAY)
  if (soon) asks.push({ tone: 'warn', text: t('ch.ask_due', { t: soon.title, s: name(soon.subjects), d: dm(ymd(almaty(new Date(soon.due_at).getTime()))) }) })
  const high = recent.find((g) => Number(g.value) >= 90)
  if (high) asks.push({ tone: 'good', text: t('ch.ask_high', { s: name(high.subjects), v: Number(high.value), d: dm(high.lesson_date) }) })
  const praises = ((praiseRes.data || []) as unknown as { id: string; kind: string; comment: string | null; created_at: string; profiles: One<{ full_name: string | null; email: string | null }> }[])
  if (praises[0] && now - new Date(praises[0].created_at).getTime() < 7 * DAY) asks.push({ tone: 'good', text: t('ch.ask_praise') })
  const askList = asks.slice(0, 4)

  // --- уроки: сегодня или ближайший учебный день (уроки «через неделю» — только в свою неделю) ---
  const dow = (d: Date) => ((d.getUTCDay() + 6) % 7) + 1 // 1 = пн
  const nowA = almaty()
  const hm = `${String(nowA.getUTCHours()).padStart(2, '0')}:${String(nowA.getUTCMinutes()).padStart(2, '0')}`
  let dayOffset = 0
  const onDay = (l: Lesson, d: Date) => l.day_of_week === dow(d) && runsOn(l.week_type, academicWeek(ymd(d)).parity)
  let dayLessons = lessons.filter((l) => onDay(l, nowA) && l.end_time.slice(0, 5) > hm)
  if (!dayLessons.length && lessons.length) {
    for (let i = 1; i <= 7; i++) {
      const d = almaty(now + i * DAY)
      const ls = lessons.filter((l) => onDay(l, d))
      if (ls.length) { dayOffset = i; dayLessons = ls; break }
    }
  }
  const dayLabel = dayOffset === 0 ? t('ch.today') : t('ch.next_day', { d: `${t(`sched.${dow(almaty(now + dayOffset * DAY))}` as 'sched.1')}, ${dm(ymd(almaty(now + dayOffset * DAY)))}` })

  // --- оценки по предметам ---
  const bySubj = new Map<string, { name: string; vals: Grade[] }>()
  for (const g of grades) {
    const e = bySubj.get(g.subject_id) ?? { name: name(g.subjects), vals: [] }
    e.vals.push(g)
    bySubj.set(g.subject_id, e)
  }
  const subjects = [...bySubj.values()].map((e) => ({ ...e, avg: avg(e.vals.map((v) => Number(v.value)))! })).sort((a, b) => a.avg - b.avg)

  // --- итоговые ---
  const finBySubj = new Map<string, { name: string; cells: Map<string, number> }>()
  for (const f of finals) {
    const e = finBySubj.get(f.subject_id) ?? { name: name(f.subjects), cells: new Map() }
    e.cells.set(f.period_type === 'year' ? 'y' : `s${f.period_number}`, f.value)
    finBySubj.set(f.subject_id, e)
  }
  const finCols = ['s1', 's2', 'y'].filter((c) => [...finBySubj.values()].some((e) => e.cells.has(c)))

  // --- преподаватели группы (по одному на человека) ---
  const teachers = new Map<string, { name: string; subjects: string[] }>()
  for (const r of (teachersRes.data || []) as unknown as { teacher_id: string; subjects: One<{ name: string }>; profiles: One<{ full_name: string | null }> }[]) {
    const e = teachers.get(r.teacher_id) ?? { name: one(r.profiles)?.full_name || '—', subjects: [] }
    e.subjects.push(name(r.subjects))
    teachers.set(r.teacher_id, e)
  }

  const kidName = kid.full_name || kid.email || t('dash.your_child')
  const tone = { good: '#16803D', warn: '#B45309', bad: '#B91C2C' }

  return (
    <AppShell {...shell}>
      <div className="relative z-10 mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:space-y-5 sm:px-6 sm:py-8">
        {/* шапка: ребёнок, группа, куратор, главные цифры */}
        <section className="rounded-2xl border p-4 sm:p-5" style={surface}>
          <div className="flex items-center gap-3">
            <Avatar name={kidName} role="student" avatarUrl={kid.avatar_url} size={56} userId={kid.id} />
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-xl font-bold sm:text-2xl">{kidName}</h1>
              <p className="text-sm text-gray-500">
                {group?.name ? t('ch.group', { g: group.name }) : ''}
                {curator?.full_name ? `${group?.name ? ' · ' : ''}${t('ch.curator', { name: curator.full_name })}` : ''}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl p-3" style={{ background: 'var(--color-bg)' }}>
              <p className="text-[11px] leading-tight text-gray-500">{t('ch.avg30')}</p>
              <p className="mt-1 flex items-center gap-1 font-display text-2xl font-bold">
                {avg30 ?? '—'}
                {trend !== null && (trend > 1 ? <TrendingUp size={18} color="#16803D" /> : trend < -1 ? <TrendingDown size={18} color="#B91C2C" /> : <Minus size={16} className="text-gray-400" />)}
              </p>
              {trend !== null && <p className="text-[11px] text-gray-500">{t(trend > 1 ? 'ch.trend_up' : trend < -1 ? 'ch.trend_down' : 'ch.trend_same')}</p>}
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--color-bg)' }}>
              <p className="text-[11px] leading-tight text-gray-500">{t('ch.att30')}</p>
              <p className="mt-1 font-display text-2xl font-bold" style={{ color: attPct === null ? undefined : attPct >= 90 ? '#16803D' : attPct >= 75 ? '#B45309' : '#B91C2C' }}>{attPct === null ? '—' : `${attPct}%`}</p>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--color-bg)' }}>
              <p className="text-[11px] leading-tight text-gray-500">{t('ch.hw_debt')}</p>
              <p className="mt-1 font-display text-2xl font-bold" style={{ color: overdue.length ? '#B91C2C' : '#16803D' }}>{overdue.length}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {curator && (
              <Link href={`/messages/dm/${curator.id}`} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
                <MessageCircle size={15} /> {t('ch.write_curator')}
              </Link>
            )}
            <Link href={`/messages/dm/${kid.id}`} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
              <MessageSquare size={15} /> {t('ch.write_child')}
            </Link>
          </div>
        </section>

        {/* только для родителя: о чём поговорить */}
        <section className="rounded-2xl border p-4 sm:p-5" style={{ ...surface, borderColor: 'color-mix(in srgb, var(--color-primary) 35%, var(--color-border))' }}>
          <h2 className="flex items-center gap-2 font-semibold"><Lightbulb size={17} style={{ color: '#D97706' }} /> {t('ch.ask_title')}</h2>
          <p className="mb-3 mt-0.5 text-xs text-gray-500">{t('ch.ask_sub')}</p>
          <ul className="space-y-2">
            {askList.length === 0 ? (
              <li className="text-sm">{t('ch.ask_calm')}</li>
            ) : (
              askList.map((a, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: tone[a.tone] }} />
                  <span>{a.text}</span>
                </li>
              ))
            )}
          </ul>
        </section>

        {/* уроки */}
        <Card icon={CalendarDays} title={dayLabel} href="/schedule" more={t('ch.full_schedule')}>
          {dayLessons.length === 0 ? (
            <p className="text-sm text-gray-500">{t('ch.no_lessons')}</p>
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
              {dayLessons.map((l, i) => {
                const n = lessonNumber(l.start_time)
                return (
                  <li key={i} className="flex items-center gap-3 py-2 text-sm">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>{n ?? '•'}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{name(one(l.teacher_subjects)?.subjects ?? null)}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-gray-500"><Clock size={12} /> {l.start_time.slice(0, 5)}</span>
                    {l.room && <span className="inline-flex shrink-0 items-center gap-1 text-xs text-gray-500"><MapPin size={12} /> {l.room}</span>}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* оценки по предметам — сначала те, где сложнее */}
        <Card icon={GraduationCap} title={t('ch.grades')} href="/grades" more={t('ch.all_grades')}>
          {subjects.length === 0 ? (
            <p className="text-sm text-gray-500">{t('ch.grades_none')}</p>
          ) : (
            <ul className="space-y-2.5">
              {subjects.map((s) => (
                <li key={s.name} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="text-[11px] text-gray-500">{t('ch.n_grades', { n: s.vals.length })}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {s.vals.slice(0, 4).map((g, i) => <GradeBadge key={i} value={Number(g.value)} size="sm" {...(isGradeKind(g.kind) && g.kind !== 'current' ? { tag: t(kindShort(g.kind)), tagTitle: t(kindName(g.kind)) } : {})} />)}
                  </div>
                  <span className="w-10 shrink-0 text-right font-display text-lg font-bold">{s.avg}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* посещаемость */}
        <Card icon={ClipboardCheck} title={t('ch.att')} href="/attendance" more={t('ch.att_all')}>
          {attTotal === 0 ? (
            <p className="text-sm text-gray-500">{t('ch.att_none')}</p>
          ) : (
            <>
              <div className="mb-3 flex h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--color-bg)' }}>
                {(['present', 'excused', 'late', 'absent'] as const).map((k) => (
                  <div key={k} style={{ width: `${(attCounts[k] / attTotal) * 100}%`, background: { present: '#16803D', excused: '#2563EB', late: '#D97706', absent: '#B91C2C' }[k] }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span><b>{attCounts.present}</b> {t('ch.att_present')}</span>
                <span><b>{attCounts.excused}</b> {t('ch.att_excused')}</span>
                <span style={{ color: '#B45309' }}><b>{attCounts.late}</b> {t('ch.att_late')}</span>
                <span style={{ color: '#B91C2C' }}><b>{attCounts.absent}</b> {t('ch.att_absent')}</span>
              </div>
              {att.filter((a) => a.status === 'absent' || a.status === 'late').length > 0 && (
                <ul className="mt-3 space-y-1 text-sm">
                  {att.filter((a) => a.status === 'absent' || a.status === 'late').slice(0, 5).map((a, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="truncate">{name(a.subjects)}</span>
                      <span className="shrink-0 text-xs" style={{ color: a.status === 'absent' ? '#B91C2C' : '#B45309' }}>{dm(a.lesson_date)} · {t(a.status === 'absent' ? 'ch.att_absent' : 'ch.att_late')}</span>
                    </li>
                  ))}
                </ul>
              )}
              {attCounts.absent > 0 && (
                <Link href="/health" className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-primary)' }}>
                  <FileHeart size={13} /> {t('ch.cert_hint')}
                </Link>
              )}
            </>
          )}
        </Card>

        {/* задания */}
        <Card icon={BookOpenCheck} title={t('ch.hw')} href="/homework" more={t('ch.hw_all')}>
          {overdue.length + upcoming.length === 0 ? (
            <p className="text-sm text-gray-500">{t('ch.hw_none')}</p>
          ) : (
            <ul className="space-y-2">
              {[...overdue, ...upcoming].slice(0, 6).map((h) => {
                const s = subs.get(h.id)
                const late = !s && new Date(h.due_at).getTime() < now
                const status = s ? (s.grade !== null ? t('ch.hw_graded', { v: s.grade }) : t('ch.hw_done')) : late ? t('ch.hw_overdue') : t('ch.hw_todo')
                const color = s ? '#16803D' : late ? '#B91C2C' : '#B45309'
                return (
                  <li key={h.id} className="flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{h.title}</p>
                      <p className="text-[11px] text-gray-500">{name(h.subjects)} · {t('ch.hw_due', { d: dm(ymd(almaty(new Date(h.due_at).getTime()))) })}</p>
                    </div>
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>{status}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* итоговые */}
        {finBySubj.size > 0 && (
          <Card icon={Award} title={t('ch.finals')} href="/grades/record" more={t('rc.open_book')}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  <th className="pb-1 font-normal" />
                  {finCols.map((c) => <th key={c} className="pb-1 text-center font-normal">{c === 'y' ? t('ch.year') : t('ch.sem', { n: c.slice(1) })}</th>)}
                </tr>
              </thead>
              <tbody>
                {[...finBySubj.values()].map((e) => (
                  <tr key={e.name}>
                    <td className="py-1 pr-2">{e.name}</td>
                    {finCols.map((c) => <td key={c} className="py-1 text-center">{e.cells.has(c) ? <GradeBadge value={e.cells.get(c)!} size="sm" /> : '—'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {/* похвалы */}
        {praises.length > 0 && (
          <Card icon={Sparkles} title={t('ch.praises')} href="/praises" more={t('ch.praises_all')}>
            <div className="flex flex-col gap-3">
              {praises.map((p, i) => {
                const s = one(p.profiles)
                return <PraiseCard key={p.id} kind={p.kind} comment={p.comment} createdAt={p.created_at} senderName={s?.full_name || s?.email || '—'} index={i} />
              })}
            </div>
          </Card>
        )}

        {/* преподаватели — сразу написать */}
        {teachers.size > 0 && (
          <Card icon={MessageCircle} title={t('ch.teachers')}>
            <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
              {[...teachers.entries()].map(([id, e]) => (
                <li key={id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{e.name}</p>
                    <p className="truncate text-[11px] text-gray-500">{[...new Set(e.subjects)].join(', ')}</p>
                  </div>
                  <Link href={`/messages/dm/${id}`} className="shrink-0 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>{t('ch.write')}</Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* как читать оценки — подсказка для родителя */}
        <Card icon={Info} title={t('ch.scale')}>
          <ul className="space-y-1.5 text-sm">
            <li className="flex items-center gap-2"><GradeBadge value={90} size="sm" /> {t('ch.scale_hi')}</li>
            <li className="flex items-center gap-2"><GradeBadge value={70} size="sm" /> {t('ch.scale_mid')}</li>
            <li className="flex items-center gap-2"><GradeBadge value={50} size="sm" /> {t('ch.scale_lo')}</li>
          </ul>
          <p className="mt-2 text-xs text-gray-500">{t('ch.scale_note')}</p>
        </Card>
      </div>
      <CollegeFooter />
    </AppShell>
  )
}
