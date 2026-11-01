import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CuratorHome, { type GroupData } from './CuratorHome'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

// Кабинет куратора: темы кураторских часов, отчёты, активность студентов группы и индивидуальная работа.
export default async function CuratorPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'teacher') redirect(['educator', 'admin'].includes(profile.role) ? '/educator/curator' : '/dashboard')

  const { data: gs } = await supabase.from('groups').select('id, name').eq('homeroom_teacher_id', user.id).order('name')
  const groups = (gs || []) as { id: string; name: string }[]
  const ids = groups.map((g) => g.id)

  let data: GroupData[] = []
  let topics: { id: string; title: string; description: string | null; planned_on: string }[] = []
  if (ids.length) {
    const [{ data: tp }, { data: hours }, { data: studs }, { data: cases }] = await Promise.all([
      supabase.from('curator_topics').select('id, title, description, planned_on').order('planned_on'),
      supabase.from('curator_hours').select('id, topic_id, group_id, held_on, title, attended, report').in('group_id', ids).order('held_on', { ascending: false }),
      supabase.from('profiles').select('id, full_name, group_id').eq('role', 'student').in('group_id', ids).order('full_name'),
      supabase.from('support_cases').select('id, student_id, status').eq('status', 'open'),
    ])
    topics = (tp || []) as typeof topics
    const studentIds = (studs || []).map((s) => s.id)
    const { data: checks } = studentIds.length
      ? await supabase.from('event_checkins').select('user_id, events(points)').in('user_id', studentIds)
      : { data: [] }
    const pts = new Map<string, { points: number; events: number }>()
    for (const c of (checks || []) as unknown as { user_id: string; events: One<{ points: number }> }[]) {
      const cur = pts.get(c.user_id) ?? { points: 0, events: 0 }
      cur.points += one(c.events)?.points ?? 0
      cur.events += 1
      pts.set(c.user_id, cur)
    }
    const openCase = new Map(((cases || []) as { id: string; student_id: string }[]).map((c) => [c.student_id, c.id]))
    data = groups.map((g) => ({
      id: g.id,
      name: g.name,
      hours: ((hours || []) as { id: string; topic_id: string | null; group_id: string; held_on: string; title: string; attended: number | null; report: string | null }[]).filter((h) => h.group_id === g.id),
      students: ((studs || []) as { id: string; full_name: string | null; group_id: string }[])
        .filter((s) => s.group_id === g.id)
        .map((s) => ({ id: s.id, name: s.full_name || '—', points: pts.get(s.id)?.points ?? 0, events: pts.get(s.id)?.events ?? 0, caseId: openCase.get(s.id) ?? null })),
    }))
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CuratorHome groups={data} topics={topics} />
    </AppShell>
  )
}
