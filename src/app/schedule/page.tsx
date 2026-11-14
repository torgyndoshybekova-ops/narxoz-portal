import { done, applied } from '@/lib/feedback'
import ScheduleViewSwitch from '@/components/ScheduleViewSwitch'
import { lessonNumber, BELLS, LUNCH } from '@/lib/bells'
import { almatyNow, toMinutes } from '@/lib/almatyTime'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import AppShell from '@/components/AppShell'
import { Clock, MapPin, X, CalendarPlus, BookOpen } from 'lucide-react'
import PrintButton from '@/components/PrintButton'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { dbMsg } from '@/lib/dbError'
import { requireActionRole } from '@/lib/actionRole'
import { academicWeek, runsOn, type WeekType } from '@/lib/weekParity'

// кто вообще может менять расписание (точные права — в RLS: преподаватель только свои уроки)
const SCHED_EDITORS = ['admin', 'deputy', 'teacher']


const SUBJECT_PALETTE = [
  { bg: 'rgba(196,18,48,0.08)', text: '#C41230' },
  { bg: 'rgba(15,118,110,0.08)', text: '#0F766E' },
  { bg: 'rgba(180,83,9,0.08)', text: '#B45309' },
  { bg: 'rgba(30,64,175,0.08)', text: '#1E40AF' },
  { bg: 'rgba(107,33,168,0.08)', text: '#6B21A8' },
  { bg: 'rgba(21,128,61,0.08)', text: '#15803D' },
]

function subjectColor(name: string | null | undefined) {
  const str = name || '?'
  let hash = 0
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) % 997
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length]
}

// неделя урока из формы: каждую / только нечётные / только чётные (база всё равно проверит значение)
function weekOf(formData: FormData): WeekType {
  const v = formData.get('week_type')
  return v === 'odd' || v === 'even' ? v : 'every'
}

async function addLesson(formData: FormData) {
  'use server'
  const teacherSubjectId = formData.get('teacher_subject_id') as string
  const dayOfWeek = Number(formData.get('day_of_week'))
  const startTime = formData.get('start_time') as string
  const endTime = formData.get('end_time') as string
  const room = formData.get('room') as string
  if (!teacherSubjectId || !dayOfWeek || !startTime || !endTime) return
  const weekType = weekOf(formData)

  const supabase = await createClient()
  await requireActionRole(supabase, '/schedule', SCHED_EDITORS)
  const { error } = await supabase.from('lessons').insert({
    teacher_subject_id: teacherSubjectId,
    day_of_week: dayOfWeek,
    start_time: startTime,
    end_time: endTime,
    room: room || null,
    week_type: weekType,
  })
  revalidatePath('/schedule')
  if (error) redirect(`/schedule?err=${encodeURIComponent(error.message)}`)
  done('/schedule', 'fb.saved')
}

// Быстрый шаблон недели: отмечаем галочками дни и номера уроков, всё создаётся за один раз
async function addTemplate(formData: FormData) {
  'use server'
  const teacherSubjectId = formData.get('teacher_subject_id') as string
  const room = ((formData.get('room') as string) || '').trim()
  const slots = formData.getAll('slot').map(String)
  if (!teacherSubjectId || slots.length === 0) return
  const weekType = weekOf(formData)

  const supabase = await createClient()
  await requireActionRole(supabase, '/schedule', SCHED_EDITORS)
  const { data: existing } = await supabase
    .from('lessons')
    .select('day_of_week, start_time, week_type')
    .eq('teacher_subject_id', teacherSubjectId)
  // уже есть урок в этой ячейке, который идёт в те же недели — повторно не создаём
  const clash = (d: number, start: string) =>
    (existing || []).some((l) => l.day_of_week === d && String(l.start_time).slice(0, 5) === start
      && (l.week_type === 'every' || weekType === 'every' || l.week_type === weekType))

  const rows = slots
    .map((v) => {
      const [d, n] = v.split('-').map(Number)
      const bell = BELLS.find((b) => b.n === n)
      if (!bell || !(d >= 1 && d <= 6)) return null
      if (clash(d, bell.start)) return null
      return { teacher_subject_id: teacherSubjectId, day_of_week: d, start_time: bell.start, end_time: bell.end, room: room || null, week_type: weekType }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  // вставляем по одному: пересечение пропускает только свой урок и не отменяет остальные
  let added = 0
  const skipped: string[] = []
  for (const r of rows) {
    const { error } = await supabase.from('lessons').insert(r)
    if (error) skipped.push(error.message)
    else added++
  }
  revalidatePath('/schedule')
  if (skipped.length) {
    {
      const { t: tt } = await getI18n()
      redirect(`/schedule?err=${encodeURIComponent(tt('sched.added_skipped', { added, skipped: skipped.length, first: dbMsg(skipped[0], tt) }))}`)
    }
  }
  done('/schedule', 'fb.saved')
}

async function deleteLesson(formData: FormData) {
  'use server'
  const id = formData.get('id') as string
  const supabase = await createClient()
  await requireActionRole(supabase, '/schedule', SCHED_EDITORS)
  applied('/schedule', await supabase.from('lessons').delete().eq('id', id).select('id'))
  revalidatePath('/schedule')
  done('/schedule', 'fb.deleted')
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { t } = await getI18n()
  const dayNames = ['', t('sched.1'), t('sched.2'), t('sched.3'), t('sched.4'), t('sched.5'), t('sched.6')]
  const { err } = await searchParams
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  let parentGroupId: string | null = null
  if (profile.role === 'parent' && profile.child_id) {
    const { data: child } = await supabase.from('profiles').select('group_id').eq('id', profile.child_id).single()
    parentGroupId = child?.group_id ?? null
  }

  // отбираем уроки в базе, а не скачиваем расписание всего колледжа: студенту и родителю — группа,
  // преподавателю — свои уроки; администрации — всё
  const scope =
    profile.role === 'student' ? { col: 'teacher_subjects.group_id', v: profile.group_id as string | null }
    : profile.role === 'parent' ? { col: 'teacher_subjects.group_id', v: parentGroupId }
    : profile.role === 'teacher' ? { col: 'teacher_subjects.teacher_id', v: user.id }
    : null
  let lessonsQuery = supabase
    .from('lessons')
    .select(`*, teacher_subjects${scope ? '!inner' : ''}(*, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name))`)
    .order('day_of_week')
    .order('start_time')
  if (scope) lessonsQuery = lessonsQuery.eq(scope.col, scope.v ?? '00000000-0000-0000-0000-000000000000') // нет группы — нет уроков
  const { data: allLessons } = await lessonsQuery

  let lessons = allLessons || []

  let myAssignments: { id: string; subjects: { name: string } | null; groups: { name: string } | null }[] = []

  if (profile.role === 'student') {
    lessons = lessons.filter((l) => l.teacher_subjects?.groups && l.teacher_subjects?.group_id === profile.group_id)
  } else if (profile.role === 'teacher') {
    lessons = lessons.filter((l) => l.teacher_subjects?.teacher_id === user.id)
    const { data } = await supabase
      .from('teacher_subjects')
      .select('id, subjects(name), groups(name)')
      .eq('teacher_id', user.id)
    type One = { name: string } | { name: string }[] | null
    myAssignments = ((data || []) as unknown as { id: string; subjects: One; groups: One }[]).map((a) => ({
      id: a.id,
      subjects: Array.isArray(a.subjects) ? a.subjects[0] || null : a.subjects,
      groups: Array.isArray(a.groups) ? a.groups[0] || null : a.groups,
    }))
  } else if (profile.role === 'parent') {
    lessons = lessons.filter((l) => l.teacher_subjects?.groups && l.teacher_subjects?.group_id === parentGroupId)
  }

  const nowA = almatyNow()
  const week = academicWeek(nowA.dateISO) // уроки «через неделю» не на этой неделе показываем бледно
  const byDay: Record<number, typeof lessons> = {}
  for (const l of lessons) {
    byDay[l.day_of_week] = byDay[l.day_of_week] || []
    byDay[l.day_of_week].push(l)
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
        {err && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {dbMsg(err, t)}
          </p>
        )}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('sched.15')}</h1>
            <p className="text-gray-500 mt-1 text-sm sm:text-base">
              {profile.role === 'admin' || profile.role === 'deputy' ? t('sched.16') : t('sched.17')}
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" title={t('wk.hint')} style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
              {t('wk.now', { n: week.n, p: t(week.parity === 'odd' ? 'wk.p_odd' : 'wk.p_even') })}
            </p>
          </div>
          <div className="no-print">
            <div className="flex flex-wrap items-center gap-2"><ScheduleViewSwitch active="list" /><PrintButton /></div>
          </div>
        </div>

        {profile.role === 'teacher' && (
          <div className="no-print">
            {myAssignments.length === 0 ? (
              <p className="text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm">
                {t('sched.18')}
              </p>
            ) : (
              <div
                className="rounded-2xl border overflow-hidden shadow-sm"
                style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
              >
                <div
                  className="flex items-center gap-2 px-5 py-4 border-b"
                  style={{ borderColor: 'var(--color-border)', background: 'rgba(196,18,48,0.05)' }}
                >
                  <CalendarPlus size={18} style={{ color: 'var(--color-primary)' }} />
                  <h2 className="font-display font-semibold text-sm sm:text-base">{t('sched.19')}</h2>
                </div>

                <form action={addLesson} className="p-5 space-y-4">
                  <div className="space-y-1">
                    <label className="block text-sm font-medium">{t('sched.20')}</label>
                    <select name="teacher_subject_id" required className={inputClass} style={inputStyle}>
                      {myAssignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.subjects?.name} — {a.groups?.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">{t('sched.21')}</label>
                      <select name="day_of_week" required className={inputClass} style={inputStyle}>
                        {dayNames.slice(1).map((d, i) => (
                          <option key={i + 1} value={i + 1}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">{t('sched.22')}</label>
                      <input type="time" name="start_time" required className={inputClass} style={inputStyle} />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">{t('sched.23')}</label>
                      <input type="time" name="end_time" required className={inputClass} style={inputStyle} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">{t('sched.24')}</label>
                      <input name="room" className={inputClass} style={inputStyle} />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">{t('wk.label')}</label>
                      <select name="week_type" defaultValue="every" className={inputClass} style={inputStyle}>
                        <option value="every">{t('wk.every')}</option>
                        <option value="odd">{t('wk.odd')}</option>
                        <option value="even">{t('wk.even')}</option>
                      </select>
                    </div>
                  </div>

                  <button className={`${buttonClass} w-full sm:w-auto`} style={buttonStyle}>
                    {t('sched.19')}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {profile.role === 'teacher' && myAssignments.length > 0 && (
          <div className="no-print rounded-2xl border overflow-hidden shadow-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
            <div className="flex items-center gap-2 px-5 py-4 border-b" style={{ borderColor: 'var(--color-border)', background: 'rgba(196,18,48,0.05)' }}>
              <CalendarPlus size={18} style={{ color: 'var(--color-primary)' }} />
              <h2 className="font-display font-semibold text-sm sm:text-base">{t('sched.25')}</h2>
            </div>
            <form action={addTemplate} className="p-5 space-y-4">
              <p className="text-sm text-gray-500">{t('sched.26')}</p>
              <select name="teacher_subject_id" required className={inputClass} style={inputStyle}>
                {myAssignments.map((a) => (
                  <option key={a.id} value={a.id}>{a.subjects?.name} — {a.groups?.name}</option>
                ))}
              </select>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr>
                      <th className="text-left font-medium text-gray-500 py-1 pr-3">{t('sched.27')}</th>
                      {dayNames.slice(1).map((d) => (
                        <th key={d} className="font-medium text-gray-500 px-2 py-1">{d.slice(0, 2)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {BELLS.map((b) => (
                      <tr key={b.n} className="border-t" style={{ borderColor: 'var(--color-border)' }}>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="font-semibold">{b.n}</span>{' '}
                          <span className="text-xs text-gray-500">{b.start}–{b.end}</span>
                        </td>
                        {[1, 2, 3, 4, 5, 6].map((d) => (
                          <td key={d} className="text-center px-2">
                            <input type="checkbox" name="slot" value={`${d}-${b.n}`} className="h-5 w-5 accent-[var(--color-primary)]" aria-label={t('sched.slot_aria', { day: dayNames[d], n: b.n })} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-gray-400">{t('sched.28', { start: LUNCH.start, end: LUNCH.end })}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input name="room" placeholder={t('sched.24')} className={inputClass} style={inputStyle} />
                <select name="week_type" defaultValue="every" aria-label={t('wk.label')} className={inputClass} style={inputStyle}>
                  <option value="every">{t('wk.every')}</option>
                  <option value="odd">{t('wk.odd')}</option>
                  <option value="even">{t('wk.even')}</option>
                </select>
              </div>
              <button className={`${buttonClass} w-full sm:w-auto`} style={buttonStyle}>{t('sched.29')}</button>
            </form>
          </div>
        )}

        <div className="space-y-6">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const dayLessons = byDay[day]
            if (!dayLessons || dayLessons.length === 0) return null

            return (
              <div key={day}>
                <div
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full mb-3 font-display font-semibold text-xs sm:text-sm"
                  style={{ background: 'rgba(28,27,26,0.06)', color: 'var(--color-ink)' }}
                >
                  {dayNames[day]}{day === nowA.dow && t('sched.30')}
                </div>
                <div className="space-y-2.5">
                  {dayLessons.map((l) => {
                    const color = subjectColor(l.teacher_subjects?.subjects?.name)
                    const thisWeek = runsOn(l.week_type, week.parity)
                    const isNow = thisWeek && day === nowA.dow && nowA.minutes >= toMinutes(l.start_time) && nowA.minutes < toMinutes(l.end_time)
                    return (
                      <div
                        key={l.id}
                        className="flex flex-wrap items-center gap-3 sm:gap-4 rounded-xl border p-4 transition-shadow hover:shadow-sm"
                        style={{
                          borderColor: 'var(--color-border)',
                          borderLeftWidth: 4,
                          borderLeftColor: color.text,
                          background: isNow ? 'rgba(196,18,48,0.07)' : 'var(--color-surface)',
                          boxShadow: isNow ? '0 0 0 1.5px var(--color-primary)' : undefined,
                          opacity: thisWeek ? 1 : 0.55,
                        }}
                      >
                        <div
                          className="flex flex-col items-center justify-center w-16 shrink-0 text-xs font-medium rounded-lg py-2"
                          style={{ background: color.bg, color: color.text }}
                        >
                          <Clock size={14} className="mb-1" />
                          {l.start_time?.slice(0, 5)}
                          <span className="opacity-60">{l.end_time?.slice(0, 5)}</span>
{lessonNumber(l.start_time) !== null && (<span className="mt-0.5 text-[10px] font-semibold">{t('sched.lesson_suffix', { n: lessonNumber(l.start_time) ?? '' })}</span>)}
                        </div>

                        <div className="flex-1 min-w-[140px]">
                          <p className="font-medium text-sm flex items-center gap-1.5">
                            <BookOpen size={14} style={{ color: color.text }} className="shrink-0" />
                            <span className="truncate">{l.teacher_subjects?.subjects?.name}</span>
                            {isNow && <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: 'var(--color-primary)' }}>{t('sched.31')}</span>}
                            {l.week_type && l.week_type !== 'every' && (
                              <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold" style={{ borderColor: 'var(--color-border)' }} title={thisWeek ? undefined : t('wk.not_this')}>
                                {t(l.week_type === 'odd' ? 'wk.odd_s' : 'wk.even_s')}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {profile.role === 'student'
                              ? l.teacher_subjects?.profiles?.full_name
                              : t('sched.32', { name: l.teacher_subjects?.groups?.name })}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 ml-auto shrink-0">
                          {l.room && (
                            <div className="flex items-center gap-1 text-xs text-gray-500">
                              <MapPin size={14} />
                              {t('sched.33', { room: l.room })}
                            </div>
                          )}

                          {profile.role === 'teacher' && l.teacher_subjects?.teacher_id === user.id && (
                            <form action={deleteLesson} className="no-print">
                              <input type="hidden" name="id" value={l.id} />
                              <button className="text-gray-300 hover:text-red-600 transition-colors">
                                <X size={16} />
                              </button>
                            </form>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {lessons.length === 0 && (
          <p className="text-gray-400 text-sm py-12 text-center">{t('sched.34')}</p>
        )}
      </div>
    </AppShell>
  )
}
