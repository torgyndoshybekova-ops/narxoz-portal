import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CasesView, { type CaseItem, type Suggestion, type StudentOpt } from './CasesView'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

// Индивидуальная работа: карточки сопровождения студентов. Видят только воспитательная работа, админ и куратор группы.
export default async function CasesPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const { student: preselect } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['educator', 'admin', 'teacher'].includes(profile.role)) redirect('/dashboard')
  const staff = profile.role !== 'teacher'

  // студенты, которым можно открыть карточку
  let studentsQ = supabase.from('profiles').select('id, full_name, group_id, groups!profiles_group_id_fkey(name)').eq('role', 'student').order('full_name')
  let curated: string[] = []
  if (!staff) {
    const { data: gs } = await supabase.from('groups').select('id').eq('homeroom_teacher_id', user.id)
    curated = (gs || []).map((g) => g.id)
    studentsQ = studentsQ.in('group_id', curated.length ? curated : ['00000000-0000-0000-0000-000000000000'])
  }
  const [{ data: st }, { data: cs }] = await Promise.all([
    studentsQ,
    supabase
      .from('support_cases')
      .select('id, student_id, reason, status, result, created_at, closed_at, profiles!support_cases_student_id_fkey(full_name, groups!profiles_group_id_fkey(name)), support_actions(kind, action_date)')
      .order('created_at', { ascending: false }),
  ])
  const students: StudentOpt[] = ((st || []) as unknown as { id: string; full_name: string | null; groups: One<{ name: string }> }[]).map((s) => ({
    id: s.id, name: s.full_name || '—', group: one(s.groups)?.name ?? null,
  }))
  const cases: CaseItem[] = ((cs || []) as unknown as {
    id: string; student_id: string; reason: string; status: 'open' | 'closed'; result: string | null; created_at: string; closed_at: string | null
    profiles: One<{ full_name: string | null; groups: One<{ name: string }> }>; support_actions: { kind: string; action_date: string }[] | null
  }[]).map((c) => {
    const p = one(c.profiles)
    const acts = c.support_actions || []
    return {
      id: c.id, student_id: c.student_id, reason: c.reason, status: c.status, result: c.result, created_at: c.created_at, closed_at: c.closed_at,
      name: p?.full_name || '—', group: one(p?.groups ?? null)?.name ?? null,
      actions: acts.length, last: acts.map((a) => a.action_date).sort().pop() ?? null,
    }
  })

  // подсказки из «зоны риска» (только у воспитательной работы и админа)
  let suggestions: Suggestion[] = []
  if (staff) {
    const { data: ov } = await supabase.rpc('director_overview', { p_days: 30 })
    const openIds = new Set(cases.filter((c) => c.status === 'open').map((c) => c.student_id))
    suggestions = (((ov as { risk?: Suggestion[] } | null)?.risk) ?? []).filter((r) => !openIds.has(r.id)).slice(0, 8)
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CasesView cases={cases} students={students} suggestions={suggestions} isTeacher={!staff} noGroup={!staff && curated.length === 0} preselect={preselect ?? null} />
    </AppShell>
  )
}
