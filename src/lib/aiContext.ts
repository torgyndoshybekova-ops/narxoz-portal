// только для сервера (импортируется из route handlers)
import type { SupabaseClient } from '@supabase/supabase-js'

// Сводка данных пользователя для ИИ. Запросы идут с его сессией, поэтому RLS отдаёт только то, что ему и так доступно.
type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)
const DAYS = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']

export async function buildAiContext(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data: p } = await supabase.from('profiles').select('full_name, role, group_id').eq('id', userId).single()
  if (!p) return ''
  const out: string[] = [`Пользователь: ${p.full_name || '—'}, роль: ${p.role}.`]

  if (p.role === 'teacher') {
    const { data: ts } = await supabase.from('teacher_subjects').select('subjects(name), groups(name)').eq('teacher_id', userId)
    const list = ((ts || []) as unknown as { subjects: One<{ name: string }>; groups: One<{ name: string }> }[])
      .map((r) => `${first(r.subjects)?.name ?? '?'} (${first(r.groups)?.name ?? '?'})`)
    if (list.length) out.push(`Ведёт: ${list.join('; ')}.`)
    return out.join('\n')
  }
  if (p.role !== 'student' || !p.group_id) return out.join('\n')

  const [{ data: g }, { data: ts }, { data: grades }, { data: hw }, { data: subs }] = await Promise.all([
    supabase.from('groups').select('name').eq('id', p.group_id).single(),
    supabase
      .from('teacher_subjects')
      .select('subjects(name), lessons(day_of_week, start_time, end_time, room)')
      .eq('group_id', p.group_id),
    supabase
      .from('grades')
      .select('value, lesson_date, subjects(name)')
      .eq('student_id', userId)
      .order('lesson_date', { ascending: false })
      .limit(150),
    supabase
      .from('homework')
      .select('id, title, due_at, subjects(name)')
      .eq('group_id', p.group_id)
      .gte('due_at', new Date(Date.now() - 14 * 864e5).toISOString())
      .order('due_at')
      .limit(30),
    supabase.from('homework_submissions').select('homework_id, status, grade').eq('student_id', userId),
  ])
  if (g?.name) out.push(`Группа: ${g.name}.`)

  type L = { day_of_week: number; start_time: string; end_time: string; room: string | null }
  const lessons: string[] = []
  for (const r of (ts || []) as unknown as { subjects: One<{ name: string }>; lessons: L[] | null }[]) {
    for (const l of r.lessons || [])
      lessons.push(`${l.day_of_week}|${DAYS[l.day_of_week]} ${l.start_time.slice(0, 5)}–${l.end_time.slice(0, 5)} ${first(r.subjects)?.name ?? '?'}${l.room ? `, ауд. ${l.room}` : ''}`)
  }
  lessons.sort()
  if (lessons.length) out.push('Расписание на неделю:\n' + lessons.map((s) => '- ' + s.split('|')[1]).join('\n'))

  const by: Record<string, number[]> = {}
  for (const r of (grades || []) as unknown as { value: number; subjects: One<{ name: string }> }[]) {
    const n = first(r.subjects)?.name ?? '?'
    ;(by[n] ||= []).push(Number(r.value))
  }
  const avg = Object.entries(by)
    .map(([n, v]) => ({ n, a: v.reduce((s, x) => s + x, 0) / v.length, c: v.length, last: v.slice(0, 5) }))
    .sort((a, b) => a.a - b.a)
  if (avg.length)
    out.push(
      'Оценки (шкала 0–100, по предметам, от слабых к сильным):\n' +
        avg.map((x) => `- ${x.n}: средний ${x.a.toFixed(1)} (${x.c} оценок), последние: ${x.last.join(', ')}`).join('\n'),
    )

  const subMap = new Map((subs || []).map((s) => [s.homework_id, s]))
  const now = Date.now()
  const hwLines = ((hw || []) as unknown as { id: string; title: string; due_at: string; subjects: One<{ name: string }> }[]).map((h) => {
    const s = subMap.get(h.id)
    const st = s ? (s.status === 'graded' ? `проверено, ${s.grade}` : 'сдано, ждёт проверки') : new Date(h.due_at).getTime() < now ? 'НЕ СДАНО, срок прошёл' : 'не сдано'
    const due = new Date(h.due_at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    return `- ${first(h.subjects)?.name ?? '?'}: «${h.title}», срок ${due} — ${st}`
  })
  if (hwLines.length) out.push('Домашние задания (последние 2 недели и будущие):\n' + hwLines.join('\n'))

  const today = new Date().toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  out.push(`Сегодня: ${today}.`)
  return out.join('\n\n')
}
