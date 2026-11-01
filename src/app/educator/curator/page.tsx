import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CuratorPlanView, { type Topic, type Control, type Report } from './CuratorPlanView'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

// Кураторские часы: план тем на семестр, контроль по группам и отчёты кураторов.
export default async function CuratorPlanPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['educator', 'admin', 'director', 'deputy'].includes(profile.role)) redirect(profile.role === 'teacher' ? '/curator' : '/dashboard')

  const [{ data: topics }, { data: control, error }, { data: hours }] = await Promise.all([
    supabase.from('curator_topics').select('id, title, description, planned_on').order('planned_on'),
    supabase.rpc('curator_control'),
    supabase
      .from('curator_hours')
      .select('id, held_on, title, attended, report, groups(name), curator:profiles!curator_hours_curator_id_fkey(full_name)')
      .order('held_on', { ascending: false })
      .limit(40),
  ])
  const reports: Report[] = ((hours || []) as unknown as { id: string; held_on: string; title: string; attended: number | null; report: string | null; groups: One<{ name: string }>; curator: One<{ full_name: string | null }> }[]).map((h) => ({
    id: h.id, date: h.held_on, title: h.title, attended: h.attended, report: h.report, group: one(h.groups)?.name ?? '—', curator: one(h.curator)?.full_name ?? null,
  }))

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CuratorPlanView topics={(topics || []) as Topic[]} control={(control as Control) ?? null} error={error?.message ?? null} reports={reports} canEdit={['educator', 'admin'].includes(profile.role)} />
    </AppShell>
  )
}
