import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import GradingSettingsView from './GradingSettingsView'
import { currentTerm, type GradingSettings } from '@/lib/vsk'

// Настройки оценивания (завуч и администратор): веса ВСК, формула итога, границы ВСК, экзамены по предметам.
export default async function GradingSettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['deputy', 'admin'].includes(profile.role)) redirect('/grades/vsk')
  const { year } = currentTerm()
  const [{ data: s }, { data: periods }, { data: subjects }] = await Promise.all([
    supabase.from('grading_settings').select('w_current, w_srs, w_sros, w_vsk, w_admission, w_exam, pass_min').eq('id', 1).maybeSingle(),
    supabase.from('vsk_periods').select('semester, vsk, start_date, end_date').eq('academic_year', year),
    supabase.from('subjects').select('id, name, has_exam').order('name'),
  ])
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <GradingSettingsView initial={s as GradingSettings} year={year}
        periods={(periods || []) as { semester: number; vsk: number; start_date: string; end_date: string }[]}
        subjects={(subjects || []) as { id: string; name: string; has_exam: boolean }[]} />
    </AppShell>
  )
}
