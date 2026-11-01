import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AiChat from './AiChat'
import { aiConfigured } from '@/lib/ai'

export default async function AiPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['student', 'teacher', 'admin'].includes(profile.role)) redirect('/dashboard')

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <AiChat configured={aiConfigured()} role={profile.role} firstName={(profile.full_name || '').split(/\s+/)[1] || (profile.full_name || '').split(/\s+/)[0] || ''} />
    </AppShell>
  )
}
