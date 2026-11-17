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
  nurse: t('role.nurse'),
  psychologist: t('role.psychologist'),
  social_ped: t('role.social_ped'),
  tech: t('role.tech'),
  janitor: t('role.janitor'),
})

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

  // весь список чатов — одним запросом к базе (последнее сообщение и непрочитанные считает Postgres, с RLS)
  type Row = {
    kind: 'group' | 'dm'; id: string; name: string; sub: string | null; role: string | null; avatar_url: string | null; unread: number
    last_content: string | null; last_at: string | null; last_sender: string | null; last_sender_name: string | null
    last_delivered: string | null; last_read: string | null
  }
  const { data: rows } = await supabase.rpc('get_chat_overview')
  const all = (rows || []) as Row[]

  const groups: ChatItem[] = all
    .filter((r) => r.kind === 'group')
    .sort((x, y) => x.name.localeCompare(y.name))
    .map((r) => ({
      kind: 'group' as const,
      id: r.id,
      name: r.name,
      sub: channelLabel(t)[r.sub || ''] || r.sub || '',
      unread: r.unread || 0,
      last: r.last_at ? { content: r.last_content || '', created_at: r.last_at, mine: r.last_sender === user.id, sender: r.last_sender_name } : null,
    }))

  const dms: ChatItem[] = all
    .filter((r) => r.kind === 'dm')
    .map((r) => ({
      kind: 'dm' as const,
      id: r.id,
      name: r.name,
      sub: roleLabel(t)[r.role || ''] || r.role || '',
      role: r.role || '',
      avatar_url: r.avatar_url,
      unread: r.unread || 0,
      last: r.last_at
        ? {
            content: r.last_content || '',
            created_at: r.last_at,
            mine: r.last_sender === user.id,
            status: r.last_read ? ('read' as const) : r.last_delivered ? ('delivered' as const) : ('sent' as const),
          }
        : null,
    }))

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ChatList me={user.id} myName={profile.full_name || profile.email} items={[...groups, ...dms]} />
    </AppShell>
  )
}
