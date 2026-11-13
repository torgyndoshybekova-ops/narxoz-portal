import { aiRoleAllowed } from '@/lib/aiRoles'
import { createClient } from '@/lib/supabase/server'
import { loadAiData } from '@/lib/aiContext'

export const runtime = 'nodejs'

// Сводка для приветствия ИИ-учителя. Считается без нейросети: быстро и не тратит лимит.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })
  if (!(await aiRoleAllowed(supabase, user.id))) return Response.json({ error: 'forbidden' }, { status: 403 })
  const d = await loadAiData(supabase, user.id)
  if (!d) return Response.json({ error: 'not_found' }, { status: 404 })

  const now = Date.now()
  const soon = d.homework.filter((h) => h.state === 'open' && new Date(h.due_at).getTime() - now < 3 * 864e5)
  const overdue = d.homework.filter((h) => h.state === 'overdue')
  const weak = d.avg.filter((x) => x.avg < 75).slice(0, 2)

  // завтрашний день недели по Алматы (1 = Пн … 6 = Сб, 7 = Вс)
  const tmr = new Date(now + 864e5 + 5 * 3600e3)
  const dow = tmr.getUTCDay() === 0 ? 7 : tmr.getUTCDay()
  const tomorrow = d.lessons.filter((l) => l.day === dow)

  return Response.json({
    role: d.role,
    name: d.name,
    soon: soon.map(({ id, title, subject, due_at }) => ({ id, title, subject, due_at })),
    overdue: overdue.map(({ id, title, subject, due_at }) => ({ id, title, subject, due_at })),
    weak: weak.map(({ subject, avg }) => ({ subject, avg })),
    tomorrow: tomorrow.map(({ start, subject }) => ({ start, subject })),
    toGrade: d.toGrade,
    subjects: d.subjects,
  })
}
