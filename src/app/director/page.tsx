import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import DirectorDashboard, { type Overview } from './DirectorDashboard'

// Аналитика колледжа для директора (и администратора). Данные — только агрегаты из director_overview().
export default async function DirectorPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['director', 'admin', 'deputy', 'educator'].includes(profile.role)) redirect('/dashboard')

  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30
  const { data, error } = await supabase.rpc('director_overview', { p_days: days })

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <DirectorDashboard data={(data as Overview) ?? null} error={error?.message ?? null} days={days} name={profile.full_name || ''} role={profile.role} />
    </AppShell>
  )
}
