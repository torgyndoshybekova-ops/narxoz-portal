import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import PsychBooking from './PsychBooking'
import type { PsychStatus, PsychTopic } from '@/lib/health'

// Студент: запись к психологу. Родитель сюда не записывается (конфиденциальность студента)
export default async function HealthPsychPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'student' && profile.role !== 'parent') redirect('/dashboard')

  const { data } = profile.role === 'student'
    ? await supabase.from('psych_requests').select('id, topic, message, preferred, anonymous, status, slot_at, place, created_at').order('created_at', { ascending: false }).limit(20)
    : { data: [] }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-2xl px-4 py-5 sm:px-6 sm:py-8">
        {profile.role === 'parent' ? (
          <p className="rounded-xl border p-6 text-sm text-gray-600" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>{t('hl.p_students_only')}</p>
        ) : (
          <PsychBooking items={(data || []) as { id: string; topic: PsychTopic; message: string | null; preferred: string | null; anonymous: boolean; status: PsychStatus; slot_at: string | null; place: string | null; created_at: string }[]} />
        )}
      </div>
    </AppShell>
  )
}
