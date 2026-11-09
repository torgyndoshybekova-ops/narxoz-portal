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

  const { data: channel } = await supabase.from('channels').select('*').eq('id', id).single()
  if (!channel) redirect('/messages')

  const { data: messages } = await supabase
    .from('messages')
    .select('*, profiles(full_name)')
    .eq('channel_id', id)
    .order('created_at', { ascending: true })

  let members: { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }[] = []
  if (channel.type === 'custom') {
    const { data } = await supabase
      .from('channel_members')
      .select('profiles(id, full_name, email, role, avatar_url)')
      .eq('channel_id', id)
    type M = (typeof members)[number]
    members = ((data || []) as unknown as { profiles: M | M[] | null }[])
      .map((row) => (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles))
      .filter((m): m is M => !!m)
  }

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
        currentUserId={user.id}
        initialMessages={messages || []}
        // закреплять в группе: создатель своей группы, преподаватели и администрация (база проверит сама)
        canPin={channel.type === 'custom' ? channel.created_by === user.id || profile.role === 'admin' : ['admin', 'educator', 'teacher'].includes(profile.role)}
      />
    </AppShell>
  )
}
