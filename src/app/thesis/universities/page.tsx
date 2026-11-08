import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { GraduationCap, ArrowLeft } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import UniversityList from './UniversityList'

// «После колледжа»: вузы для продолжения учёбы — внутри раздела «Диплом», без отдельного пункта меню
export default async function UniversitiesPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <Link href="/thesis" className="mb-4 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-[var(--color-primary)]">
          <ArrowLeft size={15} /> {t('uni.back')}
        </Link>
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
            <GraduationCap size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('uni.title')}</h1>
            <p className="text-sm text-gray-500">{t('uni.sub')}</p>
          </div>
        </div>
        <UniversityList />
      </div>
    </AppShell>
  )
}
