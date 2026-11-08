import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'
import ChatList, { type ChatItem } from './ChatList'

const channelLabel = (t: TFn): Record<string, string> => ({
  teachers_only: t('msg.1'),
  students_only: t('msg.2'),
  parents_only: t('msg.3'),
  custom: t('msg.4'),
})

const roleLabel = (t: TFn): Record<string, string> => ({
  teacher: t('grades.18'),
  student: t('grades.95'),
  parent: t('adm.2'),
  guard: t('adm.3'),
  library: t('adm.4'),
  admin: t('adm.1'),
  director: t('role.director'),
  deputy: t('role.deputy'),
  educator: t('role.educator'),
  registrar: t('role.registrar'),
  smm: t('role.smm'),
  canteen: t('role.canteen'),
})

type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

export default async function MessagesPage() {
  const { t } = await getI18n()
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  await supabase
    .from('direct_messages')
    .update({ delivered_at: new Date().toISOString() })
    .eq('recipient_id', user.id)
    .is('delivered_at', null)

  const { data: channels } = await supabase.from('channels').select('*').order('name')

  const groups: ChatItem[] = await Promise.all(
    (channels || []).map(async (c) => {
      const [{ data: readRow }, { data: lastMsg }] = await Promise.all([
        supabase.from('channel_reads').select('last_read_at').eq('channel_id', c.id).eq('user_id', user.id).maybeSingle(),
        supabase
          .from('messages')
          .select('content, created_at, sender_id, profiles(full_name)')
          .eq('channel_id', c.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])
      const { count } = await supabase
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('channel_id', c.id)
        .neq('sender_id', user.id)
        .gt('created_at', readRow?.last_read_at || '1970-01-01')
      const lm = lastMsg as unknown as { content: string; created_at: string; sender_id: string; profiles: One<{ full_name: string | null }> } | null
      return {
        kind: 'group' as const,
        id: c.id,
        name: c.name,
        sub: channelLabel(t)[c.type] || c.type,
        unread: count || 0,
        last: lm ? { content: lm.content, created_at: lm.created_at, mine: lm.sender_id === user.id, sender: first(lm.profiles)?.full_name ?? null } : null,
      }
    }),
  )

  const { data: contacts } = await supabase.rpc('get_dm_contacts')

  const dms: ChatItem[] = await Promise.all(
    ((contacts || []) as { id: string; full_name: string | null; email: string | null; role: string; avatar_url: string | null }[]).map(async (contact) => {
      const [{ data: lastMsg }, { count }] = await Promise.all([
        supabase
          .from('direct_messages')
          .select('content, created_at, sender_id, delivered_at, read_at')
          .or(`and(sender_id.eq.${user.id},recipient_id.eq.${contact.id}),and(sender_id.eq.${contact.id},recipient_id.eq.${user.id})`)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('direct_messages').select('*', { count: 'exact', head: true }).eq('sender_id', contact.id).eq('recipient_id', user.id).is('read_at', null),
      ])
      return {
        kind: 'dm' as const,
        id: contact.id,
        name: contact.full_name || contact.email || '—',
        sub: roleLabel(t)[contact.role] || contact.role,
        role: contact.role,
        avatar_url: contact.avatar_url,
        unread: count || 0,
        last: lastMsg
          ? {
              content: lastMsg.content,
              created_at: lastMsg.created_at,
              mine: lastMsg.sender_id === user.id,
              status: lastMsg.read_at ? ('read' as const) : lastMsg.delivered_at ? ('delivered' as const) : ('sent' as const),
            }
          : null,
      }
    }),
  )

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ChatList me={user.id} myName={profile.full_name || profile.email} items={[...groups, ...dms]} />
    </AppShell>
  )
}
