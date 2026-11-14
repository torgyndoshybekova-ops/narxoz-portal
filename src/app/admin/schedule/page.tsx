import { done, applied } from '@/lib/feedback'
import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BELLS, LUNCH, bellByNumber, lessonNumber } from '@/lib/bells'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { PageIntro, Empty, Notice, anim, stagger, plural, one, type One } from '@/components/adminUi'
import { X, Clock, CalendarDays, Plus, Table2 } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { dbMsg } from '@/lib/dbError'


async function addLesson(formData: FormData) {
  'use server'
  await requireAdmin(['deputy'])
  const teacherSubjectId = formData.get('teacher_subject_id') as string
  const dayOfWeek = Number(formData.get('day_of_week'))
  const bell = bellByNumber(Number(formData.get('lesson_n')))
  const startTime = bell?.start ?? ''
  const endTime = bell?.end ?? ''
  const room = formData.get('room') as string
  const wt = formData.get('week_type')
  const weekType = wt === 'odd' || wt === 'even' ? wt : 'every' // каждую неделю или «через неделю»

  const supabase = await createClient()
  const { error } = await supabase.from('lessons').insert({
    teacher_subject_id: teacherSubjectId,
    day_of_week: dayOfWeek,
    start_time: startTime,
    end_time: endTime,
    room: room || null,
    week_type: weekType,
  })
  revalidatePath('/admin/schedule')
  if (error) redirect(`/admin/schedule?err=${encodeURIComponent(error.message)}`)
  done('/admin/schedule', 'fb.saved')
}

async function deleteLesson(formData: FormData) {
  'use server'
  await requireAdmin(['deputy'])
  const id = formData.get('id') as string
  const supabase = await createClient()
  applied('/admin/schedule', await supabase.from('lessons').delete().eq('id', id).select('id'))
  revalidatePath('/admin/schedule')
  done('/admin/schedule', 'fb.deleted')
}

type TS = {
  subjects: One<{ name: string }>
  groups: One<{ name: string }>
  profiles: One<{ full_name: string | null }>
}

type AssignmentRow = TS & { id: string }

type LessonRow = {
  id: string
  day_of_week: number
  start_time: string
  end_time: string
  room: string | null
  week_type?: string | null
  teacher_subjects: One<TS>
}

export default async function ScheduleAdminPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await adminOnly(['deputy'])
  const { t, tp } = await getI18n()
  const dayNames = ['', t('sched.1'), t('sched.2'), t('sched.3'), t('sched.4'), t('sched.5'), t('sched.6'), t('sched.7')]
  const { err } = await searchParams
  const supabase = await createClient()

  const { data: assignments } = await supabase
    .from('teacher_subjects')
    .select('*, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name)')

  const { data: lessons } = await supabase
    .from('lessons')
    .select('*, teacher_subjects(*, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name))')
    .order('day_of_week')
    .order('start_time')

  const assignList = (assignments ?? []) as unknown as AssignmentRow[]
  const lessonList = (lessons ?? []) as unknown as LessonRow[]

  const byDay = new Map<number, LessonRow[]>()
  for (const l of lessonList) {
    const cur = byDay.get(l.day_of_week) ?? []
    cur.push(l)
    byDay.set(l.day_of_week, cur)
  }
  const days = Array.from(byDay.keys()).sort((a, b) => a - b)
  const total = lessonList.length

  return (
    <div className="max-w-3xl">
      {err && (
        <p role="alert" className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {dbMsg(err, t)}
        </p>
      )}
      <PageIntro
        icon={CalendarDays}
        title={t('sched.15')}
        hint={t('sched.per_week', { total, word: tp('sched.lesson_forms', total) })}
        right={
          <Link
            href="/schedule/week"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors hover:border-[var(--color-primary)]"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
          >
            <Table2 size={14} />
            {t('sched.42')}
          </Link>
        }
      />

      {assignList.length === 0 && (
        <Notice>{t('sched.43')}</Notice>
      )}

      {assignList.length > 0 && (
        <form
          action={addLesson}
          className="admin-rise mb-6 space-y-3 rounded-xl border p-4 sm:p-5"
          style={{ ...cardStyle, ...anim(80) }}
        >
          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('sched.44')}</label>
            <select name="teacher_subject_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              {assignList.map((a) => (
                <option key={a.id} value={a.id}>
                  {one(a.subjects)?.name} — {one(a.groups)?.name} ({one(a.profiles)?.full_name})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('sched.21')}</label>
              <select name="day_of_week" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                {dayNames.slice(1, 7).map((name, i) => (
                  <option key={i + 1} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="block text-sm font-medium">{t('sched.45')}</label>
              <select
                name="lesson_n"
                required
                defaultValue=""
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              >
                <option value="" disabled>
                  {t('sched.46')}
                </option>
                {BELLS.map((b) => (
                  <option key={b.n} value={b.n}>
                    {t('sched.47', { n: b.n, start: b.start, end: b.end })}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500">
                {t('sched.48', { start: LUNCH.start, end: LUNCH.end })}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('sched.24')}</label>
              <input name="room" className={inputClass + ' min-h-[44px]'} style={inputStyle} />
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('wk.label')}</label>
              <select name="week_type" defaultValue="every" className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                <option value="every">{t('wk.every')}</option>
                <option value="odd">{t('wk.odd')}</option>
                <option value="even">{t('wk.even')}</option>
              </select>
            </div>
          </div>

          <button
            className={buttonClass + ' inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 sm:w-auto'}
            style={buttonStyle}
          >
            <Plus size={16} />
            {t('sched.19')}
          </button>
        </form>
      )}

      {total === 0 && assignList.length > 0 && <Empty>{t('sched.49')}</Empty>}

      <div className="space-y-5">
        {days.map((day, di) => {
          const items = byDay.get(day) ?? []
          return (
            <section key={day} className="admin-rise" style={stagger(di, 160, 70)}>
              <div className="mb-2 flex items-center gap-2">
                <h3 className="text-sm font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
                  {dayNames[day] ?? t('sched.50', { day })}
                </h3>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
                >
                  {t('sched.items', { count: items.length, word: tp('sched.lesson_forms', items.length) })}
                </span>
              </div>
              <div className="overflow-hidden rounded-xl border" style={cardStyle}>
                {items.map((l, i) => {
                  const ts = one(l.teacher_subjects)
                  const num = lessonNumber(l.start_time)
                  return (
                    <div
                      key={l.id}
                      className="admin-row flex items-center gap-3 px-4 py-3"
                      style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                    >
                      <div
                        className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-white"
                        style={{ background: 'var(--color-primary)' }}
                      >
                        {num !== null ? (
                          <>
                            <span className="text-base font-bold leading-none">{num}</span>
                            <span className="mt-0.5 text-[9px] leading-none opacity-80">{t('sched.51')}</span>
                          </>
                        ) : (
                          <Clock size={18} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{one(ts?.subjects)?.name ?? '—'}</div>
                        <div className="truncate text-xs text-gray-500">
                          {one(ts?.groups)?.name ?? '—'} · {one(ts?.profiles)?.full_name ?? '—'}
                        </div>
                        <div className="truncate text-xs text-gray-500">
                          {l.start_time?.slice(0, 5)}–{l.end_time?.slice(0, 5)}
                          {l.room ? t('sched.52', { room: l.room }) : ''}
                          {l.week_type === 'odd' || l.week_type === 'even' ? ` · ${t(l.week_type === 'odd' ? 'wk.odd_s' : 'wk.even_s')}` : ''}
                        </div>
                      </div>
                      <form action={deleteLesson}>
                        <input type="hidden" name="id" value={l.id} />
                        <button
                          aria-label={t('sched.53')}
                          className="rounded-md p-2 text-gray-400 transition-colors hover:bg-[var(--tint-red)] hover:text-[var(--color-primary)]"
                        >
                          <X size={16} />
                        </button>
                      </form>
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
