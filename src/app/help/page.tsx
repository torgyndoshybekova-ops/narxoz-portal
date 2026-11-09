import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import HelpCallView from './HelpCallView'
import type { HelpCall } from '@/lib/health'

// «Вызвать медсестру»: преподаватель или староста группы (проверка и в базе — help_call_create)
export default async function HelpPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name, email, avatar_url, is_group_monitor')
    .eq('id', user.id)
    .single()
  if (!profile) redirect('/login')
  const allowed = profile.role === 'teacher' || profile.role === 'admin' || (profile.role === 'student' && !!profile.is_group_monitor)
  if (!allowed && profile.role !== 'student') redirect('/dashboard')

  const { data } = await supabase
    .from('help_calls')
    .select('id, room, kind, note, status, created_at, accepted_at, arrived_at, closed_at, outcome')
    .eq('created_by', user.id)
    .order('created_at', { ascending: false })
    .limit(10)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-xl px-4 py-5 sm:px-6 sm:py-8">
        <HelpCallView me={user.id} allowed={allowed} calls={(data || []) as HelpCall[]} />
      </div>
    </AppShell>
  )
}
