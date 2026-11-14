/* eslint-disable @typescript-eslint/no-explicit-any */
import type { TFn, Lang } from '@/lib/i18n/dict'
import { LOCALES } from '@/lib/i18n/dict'
import { almatyNow, toMinutes } from '@/lib/almatyTime'
import { academicWeek, addDaysISO, runsOn } from '@/lib/weekParity'
import type { Insight } from '@/lib/insights'

// Что робот знает о пользователе: подсказки по нажатию и события, на которые он реагирует.
// Всё читается обычным клиентом Supabase с RLS — робот видит ровно то, что и сам пользователь.
// Тексты переводятся здесь, на сервере; клиенту уходят готовые строки и ссылки (только внутренние).

export type RoboTip = { text: string; href?: string }
export type RoboEventKind = 'grade_good' | 'grade_ok' | 'grade_bad' | 'praise' | 'canteen'
export type RoboEvent = { id: string; kind: RoboEventKind; text: string; href?: string }
export type RoboFeed = { tips: RoboTip[]; events: RoboEvent[] }

type Profile = { id: string; role: string; group_id?: string | null }

const DAY = 24 * 3600_000

function one<T>(x: T | T[] | null | undefined): T | null {
  return Array.isArray(x) ? (x[0] ?? null) : (x ?? null)
}

// ошибки отдельных запросов не должны ломать страницу: робот просто промолчит
async function safe<T>(p: PromiseLike<T>): Promise<T | null> {
  try {
    return await p
  } catch {
    return null
  }
}

export async function robotFeed(
  supabase: any,
  profile: Profile,
  t: TFn,
  lang: Lang,
  opts: { insights?: Insight[] | Promise<Insight[]>; page?: 'dashboard' | 'profile' } = {},
): Promise<RoboFeed> {
  // подсказки собираются параллельно — порядок задаём приоритетом (меньше — раньше)
  const pt: { p: number; tip: RoboTip }[] = []
  const add = (p: number, tip: RoboTip) => pt.push({ p, tip })
  const events: RoboEvent[] = []
  const now = new Date()
  const a = almatyNow(now)
  const since2d = new Date(now.getTime() - 2 * DAY).toISOString()
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' })
  const isStudent = profile.role === 'student'
  const isTeacher = profile.role === 'teacher'

  // расписание: сегодня — следующая пара, вечером — завтрашний день
  const lessonsFor = async (dow: number, dateISO: string) => {
    let q = supabase
      .from('lessons')
      .select('start_time, week_type, teacher_subjects!inner(group_id, teacher_id, subjects(name))')
      .eq('day_of_week', dow)
      .order('start_time')
    if (isTeacher) q = q.eq('teacher_subjects.teacher_id', profile.id)
    else q = q.eq('teacher_subjects.group_id', profile.group_id)
    const r = await safe(q)
    const parity = academicWeek(dateISO).parity // уроки «через неделю» — только в свою неделю
    return (((r as any)?.data ?? []) as { start_time: string; week_type?: string; teacher_subjects: any }[]).filter((l) => runsOn(l.week_type, parity))
  }

  const tasks: Promise<void>[] = []

  if ((isStudent && profile.group_id) || isTeacher) {
    tasks.push(
      (async () => {
        const today = await lessonsFor(a.dow, a.dateISO)
        const next = today.find((l) => toMinutes(l.start_time) > a.minutes)
        if (next) {
          const subj = one(one(next.teacher_subjects)?.subjects)?.name ?? '—'
          add(2, { text: t('robo.tip_next', { subj, time: next.start_time.slice(0, 5) }), href: '/schedule' })
          return
        }
        const tomorrowDow = (a.dow % 7) + 1
        const tm = await lessonsFor(tomorrowDow, addDaysISO(a.dateISO, 1))
        add(
          2,
          tm.length
            ? { text: t('robo.tip_tomorrow', { n: tm.length, time: tm[0].start_time.slice(0, 5) }), href: '/schedule' }
            : { text: t('robo.tip_tomorrow_free') },
        )
      })(),
    )
  }

  // студент: ближайшее несданное ДЗ, свежие оценки и похвалы
  if (isStudent && profile.group_id) {
    tasks.push(
      (async () => {
        const r = await safe(
          supabase.from('homework').select('id, title, due_at').eq('group_id', profile.group_id).gt('due_at', now.toISOString()).order('due_at').limit(6),
        )
        const hw = ((r as any)?.data ?? []) as { id: string; title: string; due_at: string }[]
        if (!hw.length) return
        const s = await safe(supabase.from('homework_submissions').select('homework_id').eq('student_id', profile.id).in('homework_id', hw.map((h) => h.id)))
        const done = new Set((((s as any)?.data ?? []) as { homework_id: string }[]).map((x) => x.homework_id))
        const todo = hw.find((h) => !done.has(h.id))
        if (todo) add(3, { text: t('robo.tip_hw', { title: todo.title.slice(0, 60), date: fmtDate(todo.due_at) }), href: `/homework/${todo.id}` })
      })(),
    )
  }
  if (isStudent) {
    tasks.push(
      (async () => {
        const [g, p] = await Promise.all([
          safe(supabase.from('grades').select('id, value, created_at, subjects(name)').eq('student_id', profile.id).gte('created_at', since2d).order('created_at', { ascending: false }).limit(1)),
          safe(supabase.from('praises').select('id').eq('student_id', profile.id).gte('created_at', since2d).order('created_at', { ascending: false }).limit(1)),
        ])
        const grade = ((g as any)?.data ?? [])[0] as { id: string; value: number; subjects: any } | undefined
        if (grade) {
          const v = Number(grade.value)
          const subj = one(grade.subjects)?.name ?? '—'
          const kind: RoboEventKind = v >= 80 ? 'grade_good' : v >= 60 ? 'grade_ok' : 'grade_bad'
          events.push({ id: `g:${grade.id}`, kind, text: t(`robo.ev_${kind}`, { v, subj }), href: '/grades' })
        }
        const praise = ((p as any)?.data ?? [])[0] as { id: string } | undefined
        if (praise) events.push({ id: `p:${praise.id}`, kind: 'praise', text: t('robo.ev_praise'), href: '/praises' })
      })(),
    )
  }

  // преподаватель: работы, ждущие проверки
  if (isTeacher) {
    tasks.push(
      (async () => {
        const r = await safe(supabase.from('homework').select('id').eq('teacher_id', profile.id))
        const ids = (((r as any)?.data ?? []) as { id: string }[]).map((h) => h.id)
        if (!ids.length) return
        const c = await safe(supabase.from('homework_submissions').select('id', { count: 'exact', head: true }).in('homework_id', ids.slice(0, 200)).neq('status', 'graded'))
        const n = (c as any)?.count ?? 0
        if (n > 0) add(3, { text: t('robo.tip_to_check', { n }), href: '/homework' })
      })(),
    )
  }

  if (profile.role === 'admin') {
    tasks.push(
      (async () => {
        const c = await safe(supabase.from('invite_codes').select('id', { count: 'exact', head: true }).is('used_by', null))
        const n = (c as any)?.count ?? 0
        if (n > 0) add(3, { text: t('robo.tip_codes', { n }), href: '/admin/invites' })
      })(),
    )
  }

  // всем: непрочитанные сообщения и сегодняшний заказ в столовой
  tasks.push(
    (async () => {
      const r = await safe(supabase.rpc('get_chat_overview'))
      const n = (((r as any)?.data ?? []) as { unread: number | null }[]).reduce((s, x) => s + (x.unread ?? 0), 0)
      if (n > 0) add(4, { text: t('robo.tip_unread', { n }), href: '/messages' })
    })(),
    (async () => {
      const r = await safe(
        supabase.from('canteen_orders').select('id, number, status').eq('user_id', profile.id).eq('day', a.dateISO).eq('status', 'ready').order('created_at', { ascending: false }).limit(1),
      )
      const o = ((r as any)?.data ?? [])[0] as { id: string; number: number } | undefined
      if (!o) return
      add(1, { text: t('robo.tip_canteen', { n: o.number }), href: '/canteen' })
      events.push({ id: `c:${o.id}`, kind: 'canteen', text: t('robo.ev_canteen'), href: '/canteen' })
    })(),
  )

  await Promise.all(tasks)

  // «Требует внимания» с главной — тоже подсказки (ссылки там уже внутренние)
  const insights = (await safe(Promise.resolve(opts.insights ?? []))) ?? []
  for (const i of insights.slice(0, 2)) add(5, { text: i.text, href: i.href })

  // в конце — подсказки про самого робота, чтобы о жестах узнали
  add(8, { text: t('robo.tip_dance') })
  add(8, { text: t('robo.tip_five') })
  add(9, { text: t('robo.tip_style'), href: '/profile#robot-style' })
  if (opts.page === 'dashboard') add(9, { text: t('robo.tip_seek') })
  const tips = pt.sort((x, y) => x.p - y.p).map((x) => x.tip)

  // плохие оценки — после хороших событий: сначала порадуемся, потом поддержим
  events.sort((x, y) => Number(x.kind === 'grade_bad') - Number(y.kind === 'grade_bad'))
  return { tips: tips.slice(0, 10), events: events.slice(0, 3) }
}
