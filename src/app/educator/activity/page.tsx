import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import ActivityView, { type Activity } from './ActivityView'

// Активность студентов: отметки на мероприятиях, баллы, рейтинг студентов и групп.
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { d } = await searchParams
  const days = [30, 90, 365].includes(Number(d)) ? Number(d) : 30
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['educator', 'admin', 'director', 'deputy'].includes(profile.role)) redirect('/dashboard')
  const { data, error } = await supabase.rpc('activity_rating', { p_days: days })
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ActivityView data={(data as Activity) ?? null} error={error?.message ?? null} days={days} />
    </AppShell>
  )
}
