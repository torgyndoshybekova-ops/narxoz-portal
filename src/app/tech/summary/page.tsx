import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import { surface } from '@/lib/health'
import { TECH_KIND_EMOJI, type TechKind } from '@/lib/tech'
import { BarChart3, ThumbsUp, ThumbsDown } from 'lucide-react'

type Summary = {
  total: number; open: number; fixed: number; cannot_fix: number; urgent: number
  avg_accept_min: number | null; avg_fix_min: number | null; good: number; bad: number
  by_kind: { kind: TechKind; n: number }[]; top_rooms: { room: string; n: number }[]; broken_equipment: number
}
const PERIODS = [7, 30, 90]

// Сводка IT-поддержки для техника и руководства: без имён, только цифры
export default async function TechSummaryPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['tech', 'admin', 'director', 'deputy'].includes(profile.role)) redirect('/dashboard')

  const days = PERIODS.includes(Number((await searchParams).d)) ? Number((await searchParams).d) : 30
  const { data } = await supabase.rpc('tech_summary', { p_days: days })
  const s = (data || null) as Summary | null
  const maxRoom = Math.max(1, ...(s?.top_rooms ?? []).map((r) => r.n))
  const maxKind = Math.max(1, ...(s?.by_kind ?? []).map((r) => r.n))
  const tile = 'rounded-xl border p-4'

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#2563EB' }}>
              <BarChart3 size={22} />
            </div>
            <h1 className="font-display text-2xl font-bold">{t('tc.s_title')}</h1>
          </div>
          <div className="flex gap-1.5">
            {PERIODS.map((p) => (
              <Link key={p} href={`/tech/summary?d=${p}`} className="rounded-full border px-3 py-1.5 text-sm"
                style={days === p ? { borderColor: '#2563EB', color: '#1D4ED8', background: 'rgba(37,99,235,.08)' } : { borderColor: 'var(--color-border)' }}>
                {t('tc.s_days', { n: p })}
              </Link>
            ))}
          </div>
        </div>

        {!s || s.total === 0 ? (
          <p className="rounded-xl border p-8 text-center text-sm text-gray-500" style={surface}>{t('tc.s_none')}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className={tile} style={surface}><p className="text-xs text-gray-500">{t('tc.s_total')}</p><p className="text-2xl font-bold">{s.total}</p></div>
              <div className={tile} style={surface}><p className="text-xs text-gray-500">{t('tc.s_fixed_n')}</p><p className="text-2xl font-bold text-green-600">{s.fixed}</p></div>
              <div className={tile} style={surface}><p className="text-xs text-gray-500">{t('tc.s_accept')}</p><p className="text-2xl font-bold">{s.avg_accept_min ?? '—'}{s.avg_accept_min !== null && <span className="text-sm font-normal text-gray-500"> {t('tc.s_min', { n: '' }).trim()}</span>}</p></div>
              <div className={tile} style={surface}><p className="text-xs text-gray-500">{t('tc.s_fix')}</p><p className="text-2xl font-bold">{s.avg_fix_min ?? '—'}{s.avg_fix_min !== null && <span className="text-sm font-normal text-gray-500"> {t('tc.s_min', { n: '' }).trim()}</span>}</p></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className={tile} style={surface}>
                <p className="mb-2 text-sm font-medium">{t('tc.s_rating')}</p>
                <p className="flex items-center gap-4 text-lg font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-green-600"><ThumbsUp size={18} /> {s.good}</span>
                  <span className="inline-flex items-center gap-1.5 text-red-600"><ThumbsDown size={18} /> {s.bad}</span>
                </p>
                <p className="mt-2 text-xs text-gray-500">{t('tc.s_open')}: {s.open} · {t('tc.s_broken', { n: s.broken_equipment })}</p>
              </div>
              <div className={tile} style={surface}>
                <p className="mb-2 text-sm font-medium">{t('tc.s_kinds')}</p>
                <ul className="space-y-1.5">
                  {s.by_kind.map((k) => (
                    <li key={k.kind} className="text-sm">
                      <div className="flex justify-between"><span>{TECH_KIND_EMOJI[k.kind]} {t(`tc.k_${k.kind}`)}</span><span className="font-semibold">{k.n}</span></div>
                      <div className="mt-0.5 h-1.5 rounded-full" style={{ background: 'var(--color-border)' }}><div className="h-full rounded-full" style={{ width: `${(k.n / maxKind) * 100}%`, background: '#2563EB' }} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className={tile} style={surface}>
              <p className="mb-2 text-sm font-medium">{t('tc.s_rooms')}</p>
              <ul className="space-y-1.5">
                {s.top_rooms.map((r) => (
                  <li key={r.room} className="text-sm">
                    <div className="flex justify-between"><span>{r.room}</span><span className="font-semibold">{r.n}</span></div>
                    <div className="mt-0.5 h-1.5 rounded-full" style={{ background: 'var(--color-border)' }}><div className="h-full rounded-full" style={{ width: `${(r.n / maxRoom) * 100}%`, background: '#DC2626' }} /></div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
