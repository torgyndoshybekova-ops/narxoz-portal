import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import ContactsList from '@/components/ContactsList'

export default async function ContactsPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const { data: people } = await supabase
    .from('profiles')
    .select('*, groups!profiles_group_id_fkey(name)')
    .order('full_name')

  const { data: dmContacts } = await supabase.rpc('get_dm_contacts')
  const messageableIds = (dmContacts || []).map((c: any) => c.id)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-8 max-w-3xl space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold">Контакты</h1>
          <p className="text-gray-500 mt-1">Все преподаватели и студенты колледжа.</p>
        </div>

        <ContactsList people={people || []} messageableIds={messageableIds} />
      </div>
    </AppShell>
  )
}
