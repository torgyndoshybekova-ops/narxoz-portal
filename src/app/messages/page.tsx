import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { MessageSquare, ChevronRight, Users, Plus, Check, CheckCheck } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'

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

  const { data: channels } = await supabase.from('channels').select('*').order('name')

  const channelsWithUnread = await Promise.all(
    (channels || []).map(async (c) => {
      const { data: readRow } = await supabase
        .from('channel_reads')
        .select('last_read_at')
        .eq('channel_id', c.id)
        .eq('user_id', user.id)
        .maybeSingle()

      const since = readRow?.last_read_at || '1970-01-01'

      const { count } = await supabase
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('channel_id', c.id)
        .neq('sender_id', user.id)
        .gt('created_at', since)

      return { ...c, unread: count || 0 }
    })
  )

  const { data: contacts } = await supabase.rpc('get_dm_contacts')

  const contactsWithMeta = await Promise.all(
    (contacts || []).map(async (contact: any) => {
      const { data: lastMsg } = await supabase
        .from('direct_messages')
        .select('content, created_at, sender_id, delivered_at, read_at')
        .or(
          `and(sender_id.eq.${user.id},recipient_id.eq.${contact.id}),and(sender_id.eq.${contact.id},recipient_id.eq.${user.id})`
        )
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      const { count } = await supabase
        .from('direct_messages')
        .select('*', { count: 'exact', head: true })
        .eq('sender_id', contact.id)
        .eq('recipient_id', user.id)
        .is('read_at', null)

      return { ...contact, lastMsg, unread: count || 0 }
    })
  )

  contactsWithMeta.sort((a, b) => {
    const at = a.lastMsg?.created_at ? new Date(a.lastMsg.created_at).getTime() : 0
    const bt = b.lastMsg?.created_at ? new Date(b.lastMsg.created_at).getTime() : 0
    return bt - at
  })

  const totalUnread =
    channelsWithUnread.reduce((s, c) => s + c.unread, 0) + contactsWithMeta.reduce((s, c) => s + c.unread, 0)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-3xl space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('sched.67')}</h1>
          <p className="text-gray-500 mt-1 text-sm sm:text-base">
            {totalUnread > 0 ? t('sched.68', { totalUnread }) : t('msg.5')}
          </p>
        </div>

        <div className="grid gap-8 sm:grid-cols-2">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
                <Users size={15} />
                {t('msg.6')}
              </h2>
              <a
                href="/messages/new"
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-md transition-opacity hover:opacity-90"
                style={{ background: 'var(--color-primary)', color: '#fff' }}
              >
                <Plus size={14} />
                {t('msg.7')}
              </a>
            </div>

            <div className="space-y-3">
              {channelsWithUnread.map((c) => (
                <a
                  key={c.id}
                  href={`/messages/${c.id}`}
                  className="channel-card group flex items-center gap-4 rounded-md border p-4 transition-colors"
                  style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                >
                  <div
                    className="w-11 h-11 rounded-md flex items-center justify-center shrink-0"
                    style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}
                  >
                    <MessageSquare size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {channelLabel(t)[c.type] || c.type}
                    </p>
                  </div>
                  {c.unread > 0 && (
                    <span
                      className="inline-flex items-center justify-center min-w-[1.375rem] h-[1.375rem] px-1.5 rounded-full text-xs font-semibold text-white shrink-0"
                      style={{ background: 'var(--color-primary)' }}
                    >
                      {c.unread}
                    </span>
                  )}
                  <ChevronRight size={18} className="text-gray-300 transition-transform group-hover:translate-x-0.5 shrink-0" />
                </a>
              ))}
              {channelsWithUnread.length === 0 && (
                <p className="text-gray-400 text-sm py-6 text-center border rounded-md" style={{ borderColor: 'var(--color-border)' }}>
                  {t('msg.8')}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-500 uppercase tracking-wide">
              <MessageSquare size={15} />
              {t('msg.9')}
            </h2>

            <div className="space-y-3">
              {contactsWithMeta.map((c) => {
                const mine = c.lastMsg?.sender_id === user.id
                return (
                  <a
                    key={c.id}
                    href={`/messages/dm/${c.id}`}
                    className="channel-card group flex items-center gap-4 rounded-md border p-4 transition-colors"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    <Avatar name={c.full_name || c.email} role={c.role} avatarUrl={c.avatar_url} size={44} userId={c.id} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{c.full_name || c.email}</p>
                      <p className="text-xs text-gray-500 truncate flex items-center gap-1">
                        {mine &&
                          (c.lastMsg?.read_at ? (
                            <CheckCheck size={12} color="var(--color-primary)" className="shrink-0" />
                          ) : c.lastMsg?.delivered_at ? (
                            <CheckCheck size={12} className="text-gray-400 shrink-0" />
                          ) : (
                            <Check size={12} className="text-gray-400 shrink-0" />
                          ))}
                        <span className="truncate">{c.lastMsg?.content || roleLabel(t)[c.role] || c.role}</span>
                      </p>
                    </div>
                    {c.unread > 0 && (
                      <span
                        className="inline-flex items-center justify-center min-w-[1.375rem] h-[1.375rem] px-1.5 rounded-full text-xs font-semibold text-white shrink-0"
                        style={{ background: 'var(--color-primary)' }}
                      >
                        {c.unread}
                      </span>
                    )}
                    <ChevronRight size={18} className="text-gray-300 transition-transform group-hover:translate-x-0.5 shrink-0" />
                  </a>
                )
              })}
              {contactsWithMeta.length === 0 && (
                <p className="text-gray-400 text-sm py-6 text-center border rounded-md" style={{ borderColor: 'var(--color-border)' }}>
                  {t('msg.10')}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  )
}
