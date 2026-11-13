import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import ChatRoom from './ChatRoom'

export default async function ChannelPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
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

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) redirect('/messages')
  const { data: channel } = await supabase.from('channels').select('*').eq('id', id).single()
  if (!channel) redirect('/messages')

  const { data: latest } = await supabase
    .from('messages')
    .select('*, profiles(full_name)')
    .eq('channel_id', id)
    .order('created_at', { ascending: false })
    .limit(300)
  const messages = (latest ?? []).reverse() // последние 300, от старых к новым

  let members: { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }[] = []
  let admins: string[] = []
  if (channel.type === 'custom') {
    const { data } = await supabase
      .from('channel_members')
      .select('is_admin, profiles(id, full_name, email, role, avatar_url)')
      .eq('channel_id', id)
    type M = (typeof members)[number]
    const rows = (data || []) as unknown as { is_admin: boolean; profiles: M | M[] | null }[]
    members = rows
      .map((row) => (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles))
      .filter((m): m is M => !!m)
    admins = rows.filter((r) => r.is_admin).map((r) => (Array.isArray(r.profiles) ? r.profiles[0]?.id : r.profiles?.id)).filter((x): x is string => !!x)
  }
  // управлять своей группой: создатель, назначенные им админы и администратор портала (база проверяет сама)
  const canManage = channel.type === 'custom' && (channel.created_by === user.id || admins.includes(user.id) || profile.role === 'admin')

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ChatRoom
        channelId={id}
        channelName={channel.name}
        channelType={channel.type}
        channelDescription={channel.description}
        isCreator={channel.created_by === user.id}
        creatorId={channel.created_by}
        members={members}
        admins={admins}
        canManage={canManage}
        currentUserId={user.id}
        initialMessages={messages || []}
        // закреплять в группе: создатель своей группы, преподаватели и администрация (база проверит сама)
        canPin={channel.type === 'custom' ? canManage : ['admin', 'educator', 'teacher'].includes(profile.role)}
      />
    </AppShell>
  )
}
