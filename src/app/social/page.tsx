import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import SocialView, { type SocialStudent, type BenefitRow, type SupportRow } from './SocialView'
import { one, type One } from '@/lib/health'

// Социальный педагог: льготные категории студентов и учёт оказанной помощи
export default async function SocialPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['social_ped', 'admin'].includes(profile.role)) redirect('/dashboard')

  const [{ data: st }, { data: bs }, { data: ss }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, groups!profiles_group_id_fkey(name)').eq('role', 'student').order('full_name').limit(3000),
    supabase.from('social_benefits').select('id, student_id, category, note, doc_until, created_at').order('created_at', { ascending: false }),
    supabase.from('social_support').select('id, student_id, kind, note, given_on').order('given_on', { ascending: false }).limit(500),
  ])
  const students: SocialStudent[] = ((st || []) as unknown as { id: string; full_name: string | null; groups: One<{ name: string }> }[]).map((s) => ({
    id: s.id, name: s.full_name || '—', group: one(s.groups)?.name ?? null,
  }))

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
        <SocialView me={user.id} students={students} benefits={(bs || []) as BenefitRow[]} support={(ss || []) as SupportRow[]} />
      </div>
    </AppShell>
  )
}
