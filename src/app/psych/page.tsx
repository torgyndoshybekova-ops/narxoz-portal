import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import PsychInbox, { type InboxItem } from './PsychInbox'

// Кабинет педагога-психолога: записи (анонимные — без имени), назначение встреч, личные заметки
export default async function PsychPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'psychologist') redirect('/dashboard')

  const { data } = await supabase.rpc('psych_inbox')

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <PsychInbox me={user.id} items={(data || []) as InboxItem[]} />
      </div>
    </AppShell>
  )
}
