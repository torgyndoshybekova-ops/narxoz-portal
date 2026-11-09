import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import NurseCalls from './NurseCalls'
import { one, type HelpCall, type One } from '@/lib/health'

// Медпункт: очередь вызовов «Помощь» — обновляется сама
export default async function NurseCallsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['nurse', 'admin'].includes(profile.role)) redirect('/dashboard')

  const { data } = await supabase
    .from('help_calls')
    .select('id, room, kind, note, status, created_at, accepted_at, arrived_at, closed_at, outcome, profiles!help_calls_created_by_fkey(full_name), groups(name)')
    .order('created_at', { ascending: false })
    .limit(60)
  const calls: HelpCall[] = ((data || []) as unknown as (HelpCall & { profiles: One<{ full_name: string | null }>; groups: One<{ name: string }> })[]).map(
    ({ profiles, groups, ...c }) => ({ ...c, caller: one(profiles)?.full_name ?? null, group: one(groups)?.name ?? null }),
  )

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <NurseCalls calls={calls} />
      </div>
    </AppShell>
  )
}
