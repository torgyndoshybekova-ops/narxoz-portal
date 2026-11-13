import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import DmRoom from './DmRoom'

export default async function DmPage({
  params,
}: {
  params: Promise<{ userId: string }>
}) {
  const { userId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!profile) redirect('/login')

  // в фильтр .or(...) попадает только настоящий UUID
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) redirect('/messages')
  if (userId === user.id) redirect('/messages') // чат с самим собой не открываем

  const { data: contact } = await supabase
    .from('profiles')
    .select('id, full_name, email, role')
    .eq('id', userId)
    .single()

  if (!contact) redirect('/messages')

  const { data: latest } = await supabase
    .from('direct_messages')
    .select('*')
    .or(
      `and(sender_id.eq.${user.id},recipient_id.eq.${userId}),and(sender_id.eq.${userId},recipient_id.eq.${user.id})`
    )
    .order('created_at', { ascending: false })
    .limit(300)
  const messages = (latest ?? []).reverse() // последние 300, от старых к новым

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <DmRoom
        currentUserId={user.id}
        contactId={userId}
        contactName={contact.full_name || contact.email}
        contactRole={contact.role}
        initialMessages={messages || []}
      />
    </AppShell>
  )
}
