import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import { Activity, Siren, FileHeart, Brain, HandHeart } from 'lucide-react'
import { surface } from '@/lib/health'

type Summary = {
  calls: { total: number; closed: number; cancelled: number; avg_accept_min: number | null; avg_arrive_min: number | null; by_kind: Record<string, number> }
  certs: { total: number; approved: number; rejected: number; pending: number; excused: number }
  psych: { total: number; scheduled: number; done: number }
  social: { students: number; by_category: Record<string, number>; support: number }
}
const PERIODS = [7, 30, 90]

// карточка с одним большим числом
function Card({ icon: Icon, color, title, big, children }: { icon: typeof Siren; color: string; title: string; big: number; children?: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border p-5" style={surface}>
      <p className="flex items-center gap-2 text-sm font-medium text-gray-500"><Icon size={16} style={{ color }} /> {title}</p>
      <p className="font-display text-3xl font-bold">{big}</p>
      <div className="space-y-1 text-sm text-gray-600">{children}</div>
    </div>
  )
}

// Сводка для руководства: только числа. Имён, диагнозов и тем обращений здесь нет — это конфиденциально
export default async function HealthSummaryPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { t } = await getI18n()
  const { d } = await searchParams
  const days = PERIODS.includes(Number(d)) ? Number(d) : 30
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['director', 'admin', 'deputy', 'educator'].includes(profile.role)) redirect('/dashboard')

  const { data } = await supabase.rpc('health_summary', { p_days: days })
  const s = data as Summary | null

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: 'var(--color-primary)' }}>
              <Activity size={22} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold">{t('hl.sum_title')}</h1>
              <p className="text-sm text-gray-500">{t('hl.sum_sub')}</p>
            </div>
          </div>
          <div className="inline-flex rounded-lg border p-1" style={{ borderColor: 'var(--color-border)' }}>
            {PERIODS.map((p) => (
              <Link key={p} href={`/health/summary?d=${p}`} className="rounded-md px-3 py-1.5 text-sm"
                style={p === days ? { background: 'var(--color-primary)', color: '#fff' } : undefined}>
                {t('hl.sum_days', { n: p })}
              </Link>
            ))}
          </div>
        </div>

        {s && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Card icon={Siren} color="#DC2626" title={t('hl.sum_calls')} big={s.calls.total}>
              {s.calls.avg_accept_min !== null && <p>{t('hl.sum_accept', { m: s.calls.avg_accept_min })}</p>}
              {s.calls.avg_arrive_min !== null && <p>{t('hl.sum_arrive', { m: s.calls.avg_arrive_min })}</p>}
              <p className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(s.calls.by_kind).map(([k, n]) => (
                  <span key={k} className="rounded-full px-2 py-0.5 text-xs" style={{ background: 'rgba(220,38,38,.08)' }}>{t(`hl.k_${k as 'other'}`)} · {n}</span>
                ))}
              </p>
            </Card>
            <Card icon={FileHeart} color="#B45309" title={t('hl.sum_certs')} big={s.certs.total}>
              <p>{t('hl.sum_certs_line', { a: s.certs.approved, r: s.certs.rejected, p: s.certs.pending })}</p>
              <p>{t('hl.c_excused', { n: s.certs.excused })}</p>
            </Card>
            <Card icon={Brain} color="#0E7490" title={t('hl.sum_psych')} big={s.psych.total}>
              <p>{t('hl.sum_psych_line', { s: s.psych.scheduled, d: s.psych.done })}</p>
            </Card>
            <Card icon={HandHeart} color="#15803D" title={t('hl.sum_social')} big={s.social.students}>
              <p className="flex flex-wrap gap-1.5">
                {Object.entries(s.social.by_category).map(([k, n]) => (
                  <span key={k} className="rounded-full px-2 py-0.5 text-xs" style={{ background: 'rgba(22,128,61,.08)' }}>{t(`hl.b_${k as 'other'}`)} · {n}</span>
                ))}
              </p>
              <p>{t('hl.sum_support', { n: s.social.support })}</p>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  )
}
