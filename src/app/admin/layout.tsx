import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AdminTabs from '@/components/AdminTabs'
import { ShieldCheck } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { t } = await getI18n()
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()

  if (!['admin', 'deputy', 'registrar'].includes(profile?.role)) redirect('/dashboard')
  const deputy = profile.role === 'deputy'
  const registrar = profile.role === 'registrar'

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="pt-5 sm:pt-8">
        <div className="admin-rise mb-4 flex items-center gap-3 px-4 sm:px-8">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
          >
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold leading-tight sm:text-2xl">{deputy ? t('dep.title') : registrar ? t('reg.title') : t('adm.87')}</h1>
            <p className="text-sm text-gray-500">{deputy ? t('dep.sub') : registrar ? t('reg.sub') : t('adm.88')}</p>
          </div>
        </div>
        <AdminTabs role={profile.role} />
        <div className="w-full max-w-6xl p-4 sm:p-8">{children}</div>
      </div>
    </AppShell>
  )
}
