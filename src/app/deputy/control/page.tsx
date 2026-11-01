import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import ControlView, { type Control } from './ControlView'

// Контроль учебной части: пустые журналы, итоговые оценки, нагрузка преподавателей, «окна» в расписании.
export default async function ControlPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['deputy', 'admin', 'director'].includes(profile.role)) redirect('/dashboard')
  const { data, error } = await supabase.rpc('deputy_control')
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ControlView data={(data as Control) ?? null} error={error?.message ?? null} />
    </AppShell>
  )
}
