import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import CheckinResult from './CheckinResult'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Сюда ведёт QR-код мероприятия: студент открывает ссылку — и отмечен.
export default async function CheckinPage({ searchParams }: { searchParams: Promise<{ e?: string; c?: string }> }) {
  const { e, c } = await searchParams
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')

  let result: { title: string; points: number; already: boolean } | null = null
  let err = ''
  if (!e || !c || !UUID.test(e)) err = t('edu.ci_bad_link')
  else if (profile.role !== 'student') err = t('edu.ci_only_student')
  else {
    const { data, error } = await supabase.rpc('event_checkin', { p_event: e, p_code: c.slice(0, 20) })
    if (error) err = error.message
    else result = data as typeof result
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CheckinResult result={result} err={err} />
    </AppShell>
  )
}
