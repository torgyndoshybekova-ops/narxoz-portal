import Link from 'next/link'
import AskGradeLink from '@/components/AskGradeLink'
import { CountUpBadge, NewGradesMark } from '@/components/Motion'
import GradeBadge from '@/components/GradeBadge'
import ProgressChart from '@/components/ProgressChart'
import GradeKindsLegend from '@/components/GradeKindsLegend'
import { isGradeKind, kindName, kindShort } from '@/lib/gradeKinds'
import { averageGpa } from '@/lib/gpa'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES } from '@/lib/i18n/dict'
import type { Key } from '@/lib/i18n/dict'
import { ArrowLeft, Eye, BookOpen, CalendarCheck, GraduationCap, BarChart3, ClipboardList } from 'lucide-react'
import type { createClient } from '@/lib/supabase/server'

type Client = Awaited<ReturnType<typeof createClient>>
type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

export type GradeRow = {
  id: string
  subject_id: string
  value: number | string
  lesson_date: string
  comment: string | null
  kind?: string | null
  created_at?: string | null
  subjects: One<{ name: string }>
  profiles: One<{ full_name: string | null }>
}

const PERIOD_SHORT: Record<string, Key> = {
  'quarter-1': 'grades.39', 'quarter-2': 'grades.41', 'quarter-3': 'grades.43', 'quarter-4': 'grades.45',
  'semester-1': 'grades.47', 'semester-2': 'grades.49', 'year-1': 'grades.50', 'exam-1': 'grades.52',
}

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b px-4 py-3 last:border-0" style={{ borderColor: 'var(--color-border)' }}>
      <p className="text-xs text-gray-500">{label}</p>
      <div className="mt-0.5 font-semibold leading-snug">{children}</div>
    </div>
  )
}

function Stat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-md border p-3.5" style={surface}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white" style={{ background: 'var(--color-primary)' }}>
        <Icon size={18} />
      </div>
      <div className="min-w-0">
        <div className="font-display text-xl font-bold leading-none">{value}</div>
        <p className="mt-1 truncate text-xs text-gray-500">{label}</p>
      </div>
    </div>
  )
}

type Subject = { id: string; name: string; teacher: string | null; grades: GradeRow[] }

/** Оценки студента по дисциплинам: карточки дисциплин и отдельная страница каждой. */
export default async function StudentGrades({
  supabase,
  userId,
  groupId,
  grades,
  subjectId,
  canAsk = false,
}: {
  supabase: Client
  userId: string
  groupId: string | null
  grades: GradeRow[]
  subjectId?: string
  canAsk?: boolean // студент или родитель — показываем «Вопрос по оценке»
}) {
  const { t, lang } = await getI18n()
  // тип оценки — метка-буква (текущая — без метки)
  const tagOf = (k?: string | null) => (isGradeKind(k) && k !== 'current' ? { tag: t(kindShort(k)), tagTitle: t(kindName(k)) } : {})
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(LOCALES[lang], o)

  // дисциплины группы (даже без оценок) + те, по которым оценки уже есть
  const [{ data: ts }, { data: group }] = await Promise.all([
    groupId
      ? supabase.from('teacher_subjects').select('subject_id, subjects(name), profiles!teacher_subjects_teacher_id_fkey(full_name)').eq('group_id', groupId)
      : Promise.resolve({ data: [] as { subject_id: string; subjects: One<{ name: string }>; profiles: One<{ full_name: string | null }> }[] }),
    groupId ? supabase.from('groups').select('name').eq('id', groupId).maybeSingle() : Promise.resolve({ data: null as { name: string } | null }),
  ])
  const map = new Map<string, Subject>()
  for (const r of ts || []) {
    if (!map.has(r.subject_id)) map.set(r.subject_id, { id: r.subject_id, name: first(r.subjects)?.name || '—', teacher: first(r.profiles)?.full_name || null, grades: [] })
  }
  for (const g of grades) {
    if (!map.has(g.subject_id)) map.set(g.subject_id, { id: g.subject_id, name: first(g.subjects)?.name || '—', teacher: first(g.profiles)?.full_name || null, grades: [] })
    const s = map.get(g.subject_id)!
    s.grades.push(g)
    if (!s.teacher) s.teacher = first(g.profiles)?.full_name || null
  }
  const subjects = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, LOCALES[lang]))
  const groupName = group?.name || '—'
  const avg = (v: GradeRow[]) => (v.length ? Math.round(v.reduce((a, g) => a + Number(g.value), 0) / v.length) : null)

  const active = subjectId ? subjects.find((s) => s.id === subjectId) : undefined

  // ---------- список дисциплин ----------
  if (!active) {
    return (
      <section className="space-y-3">
        <NewGradesMark storeKey={userId} items={grades.map((g) => ({ id: g.id, at: g.created_at ?? null }))} />
        <div>
          <h2 className="font-display text-xl font-bold">{t('gr2.subjects')}</h2>
          <p className="text-sm text-gray-500">{t('gr2.subjects_hint')}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {subjects.map((s) => {
            const a = avg(s.grades)
            const last = s.grades.slice(-5).reverse()
            return (
              <article key={s.id} id={`subj-${s.id}`} className="flex flex-col overflow-hidden rounded-md border" style={surface}>
                <Row label={t('gr2.discipline')}>{s.name}</Row>
                <Row label={t('grades.18')}>{s.teacher || t('gr2.none')}</Row>
                <Row label={t('gr2.group')}>{groupName}</Row>
                <Row label={t('gr2.avg')}>
                  {a !== null ? (
                    <span className="inline-flex items-center gap-2">
                      <CountUpBadge value={a} storeKey={`${userId}:${s.id}`} />
                      <span className="text-xs font-normal text-gray-500">{t('gr2.count')}: {s.grades.length}</span>
                    </span>
                  ) : (
                    <span className="font-normal text-gray-400">{t('gr2.no_grades')}</span>
                  )}
                </Row>
                {last.length > 0 && (
                  <Row label={t('gr2.last')}>
                    <span className="flex flex-wrap gap-1.5">
                      {last.map((g) => <span key={g.id} data-grade={g.id} className="inline-flex rounded-lg"><GradeBadge value={Number(g.value)} size="sm" /></span>)}
                    </span>
                  </Row>
                )}
                <div className="mt-auto p-3">
                  <Link
                    href={`/grades?s=${s.id}`}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-md border text-sm font-medium transition-colors hover:bg-black/5"
                    style={{ borderColor: 'var(--color-border)' }}
                    aria-label={`${t('gr2.open')}: ${s.name}`}
                  >
                    <Eye size={17} /> {t('gr2.open')}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
        {subjects.length === 0 && <p className="rounded-md border p-6 text-center text-sm text-gray-400" style={surface}>{t('grades.19')}</p>}
      </section>
    )
  }

  // ---------- одна дисциплина ----------
  const [{ data: att }, { data: finals }] = await Promise.all([
    supabase.from('attendance').select('status').eq('student_id', userId).eq('subject_id', active.id),
    supabase.from('final_grades').select('period_type, period_number, value, academic_year').eq('student_id', userId).eq('subject_id', active.id).order('academic_year', { ascending: false }),
  ])
  const present = (att || []).filter((a) => a.status !== 'absent').length
  const attPct = att?.length ? Math.round((present / att.length) * 100) : null
  const a = avg(active.grades)
  const gpa = averageGpa(active.grades.map((g) => Number(g.value)))
  const latestYear = finals?.[0]?.academic_year
  const yearFinals = (finals || []).filter((f) => f.academic_year === latestYear)
  const chart = active.grades.map((g) => ({ date: fmt(g.lesson_date, { day: '2-digit', month: '2-digit' }), value: Number(g.value) }))
  const byMonth = new Map<string, GradeRow[]>()
  for (const g of [...active.grades].reverse()) {
    const k = g.lesson_date.slice(0, 7)
    byMonth.set(k, [...(byMonth.get(k) || []), g])
  }

  return (
    <section className="space-y-5">
      <NewGradesMark storeKey={userId} items={grades.map((g) => ({ id: g.id, at: g.created_at ?? null }))} />
      <Link href="/grades" className="inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
        <ArrowLeft size={16} /> {t('gr2.all')}
      </Link>

      {/* переключатель дисциплин */}
      {subjects.length > 1 && (
        <nav className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={t('gr2.subjects')}>
          {/* текущая дисциплина первой — на телефоне её видно без прокрутки */}
          {[active, ...subjects.filter((x) => x.id !== active.id)].map((s) => (
            <Link
              key={s.id}
              href={`/grades?s=${s.id}`}
              aria-current={s.id === active.id ? 'page' : undefined}
              className="shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium"
              style={
                s.id === active.id
                  ? { background: 'var(--color-primary)', color: '#fff' }
                  : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }
              }
            >
              {s.name}
            </Link>
          ))}
        </nav>
      )}

      <div className="overflow-hidden rounded-md border" style={surface}>
        <Row label={t('gr2.discipline')}>{active.name}</Row>
        <Row label={t('grades.18')}>{active.teacher || t('gr2.none')}</Row>
        <Row label={t('gr2.group')}>{groupName}</Row>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={BarChart3} label={t('gr2.avg')} value={a !== null ? <CountUpBadge value={a} storeKey={`${userId}:${active.id}`} /> : '—'} />
        <Stat icon={GraduationCap} label="GPA" value={gpa !== null ? gpa.toFixed(2) : '—'} />
        <Stat icon={BookOpen} label={t('gr2.count')} value={active.grades.length} />
        <Stat icon={CalendarCheck} label={t('gr2.attendance')} value={attPct !== null ? `${attPct}%` : '—'} />
      </div>

      {yearFinals.length > 0 && (
        <div className="rounded-md border p-4" style={surface}>
          <h3 className="mb-2 text-sm font-medium text-gray-500">{t('gr2.finals')}</h3>
          <div className="flex flex-wrap gap-2">
            {yearFinals.map((f) => {
              const k = PERIOD_SHORT[`${f.period_type}-${f.period_number}`]
              return (
                <span key={`${f.period_type}-${f.period_number}`} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                  <span className="text-gray-500">{k ? t(k) : f.period_type}</span>
                  <GradeBadge value={Number(f.value)} size="sm" />
                </span>
              )
            })}
          </div>
        </div>
      )}

      {active.grades.length > 1 && (
        <div>
          <h3 className="mb-2 text-sm font-medium text-gray-500">{t('grades.15')}</h3>
          <ProgressChart data={chart} />
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-medium text-gray-500">{t('gr2.lessons')}</h3>
        {active.grades.length === 0 && <p className="rounded-md border p-6 text-center text-sm text-gray-400" style={surface}>{t('gr2.no_grades')}</p>}
        {[...byMonth.entries()].map(([m, list]) => (
          <div key={m} className="overflow-hidden rounded-md border" style={surface}>
            <div className="border-b px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
              {fmt(`${m}-15`, { month: 'long', year: 'numeric' })}
            </div>
            {list.map((g) => (
              <div key={g.id} className="flex items-center gap-3 border-b px-4 py-3 last:border-0" style={{ borderColor: 'var(--color-border)' }}>
                <div className="w-24 shrink-0">
                  <p className="text-sm font-medium">{fmt(g.lesson_date, { day: 'numeric', month: 'short' })}</p>
                  <p className="text-xs capitalize text-gray-500">{fmt(g.lesson_date, { weekday: 'short' })}</p>
                </div>
                <div className="min-w-0 flex-1 text-sm text-gray-600">{g.comment}</div>
                <span data-grade={g.id} className="inline-flex rounded-lg"><GradeBadge value={Number(g.value)} {...tagOf(g.kind)} /></span>
                {canAsk && <AskGradeLink gradeId={g.id} compact />}
              </div>
            ))}
          </div>
        ))}
      </div>

      <GradeKindsLegend />

      <Link href="/grades/vsk" className="flex min-h-[44px] items-center justify-center gap-2 rounded-md border text-sm font-medium hover:bg-black/5" style={surface}>
        <ClipboardList size={16} /> {t('gr2.vsk')}
      </Link>
    </section>
  )
}
