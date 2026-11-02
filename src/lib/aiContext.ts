// только для сервера (импортируется из route handlers)
import type { SupabaseClient } from '@supabase/supabase-js'

// Данные пользователя для ИИ. Запросы идут с его сессией, поэтому RLS отдаёт только то, что ему и так доступно.
type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)
const DAYS = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']

export type HwState = 'graded' | 'submitted' | 'overdue' | 'open'
export type AiData = {
  name: string
  role: string
  group: string | null
  lessons: { day: number; start: string; end: string; subject: string; room: string | null }[]
  avg: { subject: string; avg: number; count: number; last: number[] }[]
  homework: { id: string; title: string; subject: string; due_at: string; state: HwState; grade: number | null }[]
  teaching: { subject: string; group: string }[]
  toGrade: number
  subjects: string[]
}

export async function loadAiData(supabase: SupabaseClient, userId: string): Promise<AiData | null> {
  const { data: p } = await supabase.from('profiles').select('full_name, role, group_id').eq('id', userId).single()
  if (!p) return null
  const d: AiData = { name: p.full_name || '', role: p.role, group: null, lessons: [], avg: [], homework: [], teaching: [], toGrade: 0, subjects: [] }

  if (p.role === 'teacher' || p.role === 'admin') {
    const [{ data: ts }, { data: hw }] = await Promise.all([
      supabase.from('teacher_subjects').select('subjects(name), groups(name)').eq('teacher_id', userId),
      supabase.from('homework').select('id').eq('teacher_id', userId),
    ])
    d.teaching = ((ts || []) as unknown as { subjects: One<{ name: string }>; groups: One<{ name: string }> }[]).map((r) => ({
      subject: first(r.subjects)?.name ?? '?',
      group: first(r.groups)?.name ?? '?',
    }))
    d.subjects = [...new Set(d.teaching.map((x) => x.subject))]
    const ids = (hw || []).map((h) => h.id)
    if (ids.length) {
      const { count } = await supabase
        .from('homework_submissions')
        .select('id', { count: 'exact', head: true })
        .in('homework_id', ids)
        .eq('status', 'submitted')
      d.toGrade = count ?? 0
    }
    return d
  }
  if (p.role !== 'student' || !p.group_id) return d

  const [{ data: g }, { data: ts }, { data: grades }, { data: hw }, { data: subs }] = await Promise.all([
    supabase.from('groups').select('name').eq('id', p.group_id).single(),
    supabase.from('teacher_subjects').select('subjects(name), lessons(day_of_week, start_time, end_time, room)').eq('group_id', p.group_id),
    supabase.from('grades').select('value, lesson_date, subjects(name)').eq('student_id', userId).order('lesson_date', { ascending: false }).limit(150),
    supabase
      .from('homework')
      .select('id, title, due_at, subjects(name)')
      .eq('group_id', p.group_id)
      .gte('due_at', new Date(Date.now() - 14 * 864e5).toISOString())
      .order('due_at')
      .limit(30),
    supabase.from('homework_submissions').select('homework_id, status, grade').eq('student_id', userId),
  ])
  d.group = g?.name ?? null

  type L = { day_of_week: number; start_time: string; end_time: string; room: string | null }
  for (const r of (ts || []) as unknown as { subjects: One<{ name: string }>; lessons: L[] | null }[]) {
    const subject = first(r.subjects)?.name ?? '?'
    d.subjects.push(subject)
    for (const l of r.lessons || []) d.lessons.push({ day: l.day_of_week, start: l.start_time.slice(0, 5), end: l.end_time.slice(0, 5), subject, room: l.room })
  }
  d.subjects = [...new Set(d.subjects)]
  d.lessons.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))

  const by: Record<string, number[]> = {}
  for (const r of (grades || []) as unknown as { value: number; subjects: One<{ name: string }> }[]) {
    const n = first(r.subjects)?.name ?? '?'
    ;(by[n] ||= []).push(Number(r.value))
  }
  d.avg = Object.entries(by)
    .map(([subject, v]) => ({ subject, avg: Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10, count: v.length, last: v.slice(0, 5) }))
    .sort((a, b) => a.avg - b.avg)

  const subMap = new Map((subs || []).map((s) => [s.homework_id, s]))
  const now = Date.now()
  d.homework = ((hw || []) as unknown as { id: string; title: string; due_at: string; subjects: One<{ name: string }> }[]).map((h) => {
    const s = subMap.get(h.id)
    const state: HwState = s ? (s.status === 'graded' ? 'graded' : 'submitted') : new Date(h.due_at).getTime() < now ? 'overdue' : 'open'
    return { id: h.id, title: h.title, subject: first(h.subjects)?.name ?? '?', due_at: h.due_at, state, grade: s?.grade ?? null }
  })
  return d
}

const HW_RU: Record<HwState, string> = { graded: 'проверено', submitted: 'сдано, ждёт проверки', overdue: 'НЕ СДАНО, срок прошёл', open: 'не сдано' }

export function aiContextText(d: AiData | null): string {
  if (!d) return ''
  // во внешний ИИ уходит только имя (первое слово), без фамилии и почты
  const out: string[] = [`Пользователь: ${d.name.trim().split(/\s+/)[0] || '—'}, роль: ${d.role}.`]
  if (d.teaching.length) out.push(`Ведёт: ${d.teaching.map((x) => `${x.subject} (${x.group})`).join('; ')}. Работ ждут проверки: ${d.toGrade}.`)
  if (d.group) out.push(`Группа: ${d.group}.`)
  if (d.lessons.length)
    out.push('Расписание на неделю:\n' + d.lessons.map((l) => `- ${DAYS[l.day]} ${l.start}–${l.end} ${l.subject}${l.room ? `, ауд. ${l.room}` : ''}`).join('\n'))
  if (d.avg.length)
    out.push('Оценки (шкала 0–100, от слабых к сильным):\n' + d.avg.map((x) => `- ${x.subject}: средний ${x.avg} (${x.count} оценок), последние: ${x.last.join(', ')}`).join('\n'))
  if (d.homework.length)
    out.push(
      'Домашние задания (последние 2 недели и будущие):\n' +
        d.homework
          .map((h) => {
            const due = new Date(h.due_at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
            return `- ${h.subject}: «${h.title}», срок ${due} — ${HW_RU[h.state]}${h.state === 'graded' ? `, ${h.grade}` : ''}`
          })
          .join('\n'),
    )
  out.push(`Сегодня: ${new Date().toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`)
  return out.join('\n\n')
}

export async function buildAiContext(supabase: SupabaseClient, userId: string) {
  return aiContextText(await loadAiData(supabase, userId))
}
