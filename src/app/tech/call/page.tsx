import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import TechCallView from './TechCallView'
import type { Equipment, Room, TechTicket } from '@/lib/tech'

// «Вызвать техника»: преподаватель или староста группы (проверка и в базе — tech_ticket_create)
export default async function TechCallPage() {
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

  const [{ data: tickets }, { data: rooms }, { data: equipment }] = await Promise.all([
    supabase
      .from('tech_tickets')
      .select('id, room, kind, urgent, note, status, created_at, accepted_at, arrived_at, closed_at, outcome, rating, rating_note, equipment_id')
      .eq('created_by', user.id)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase.from('rooms').select('id, name, building, note').order('name'),
    allowed ? supabase.from('equipment').select('id, room_id, kind, name, inv_number, status, note').neq('status', 'written_off').order('name') : Promise.resolve({ data: [] }),
  ])

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-xl px-4 py-5 sm:px-6 sm:py-8">
        <TechCallView
          me={user.id}
          allowed={allowed}
          tickets={(tickets || []) as TechTicket[]}
          rooms={(rooms || []) as Room[]}
          equipment={(equipment || []) as Equipment[]}
        />
      </div>
    </AppShell>
  )
}
