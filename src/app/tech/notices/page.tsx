import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { done, failed } from '@/lib/feedback'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { fmtAlmaty, surface } from '@/lib/health'
import { NOTICE_TONE, type TechNotice } from '@/lib/tech'
import { Megaphone, Check } from 'lucide-react'

const BACK = '/tech/notices'
const SEVERITIES = ['outage', 'warning', 'info'] as const

async function techOnly() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!['tech', 'admin'].includes(data?.role ?? '')) redirect('/dashboard')
  return supabase
}

async function publish(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const title = String(fd.get('title') || '').trim().slice(0, 120)
  const area = String(fd.get('area') || '').trim().slice(0, 60) || null
  const body = String(fd.get('body') || '').trim().slice(0, 500) || null
  const sev = String(fd.get('severity') || 'warning')
  const severity = (SEVERITIES as readonly string[]).includes(sev) ? sev : 'warning'
  // время «починим к» вводится по Алматы (UTC+5)
  const until = String(fd.get('until') || '')
  const until_at = /^\d{2}:\d{2}$/.test(until)
    ? (() => {
        const d = new Date(Date.now() + 5 * 3600_000)
        const [h, m] = until.split(':').map(Number)
        const at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m) - 5 * 3600_000
        return new Date(at < Date.now() ? at + 86400000 : at).toISOString()
      })()
    : null
  if (title.length < 3) return
  const { error } = await supabase.from('tech_notices').insert({ title, area, body, severity, until_at })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK)
}

async function resolve(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const { error } = await supabase.from('tech_notices').update({ active: false }).eq('id', String(fd.get('id') || ''))
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK)
}

// «Известная проблема»: баннер у всех пользователей, пока техник его не снимет
export default async function TechNoticesPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['tech', 'admin'].includes(profile.role)) redirect('/dashboard')

  const { data } = await supabase.from('tech_notices').select('id, title, body, area, severity, until_at, active, created_at, resolved_at').order('created_at', { ascending: false }).limit(30)
  const all = (data || []) as TechNotice[]
  const active = all.filter((n) => n.active)
  const past = all.filter((n) => !n.active).slice(0, 10)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#D97706' }}>
            <Megaphone size={22} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">{t('tc.n_title')}</h1>
            <p className="text-sm text-gray-500">{t('tc.n_hint')}</p>
          </div>
        </div>

        <form action={publish} className="space-y-3 rounded-xl border p-4" style={surface}>
          <label className="block text-sm font-medium">
            {t('tc.n_what')}
            <input name="title" required minLength={3} maxLength={120} placeholder={t('tc.n_what_ph')} className={inputClass + ' mt-1.5'} style={inputStyle} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {t('tc.n_area')}
              <input name="area" maxLength={60} placeholder={t('tc.n_area_ph')} className={inputClass + ' mt-1.5'} style={inputStyle} />
            </label>
            <label className="block text-sm font-medium">
              {t('tc.n_until')}
              <input name="until" type="time" className={inputClass + ' mt-1.5'} style={inputStyle} />
            </label>
          </div>
          <label className="block text-sm font-medium">
            {t('tc.n_body')}
            <input name="body" maxLength={500} className={inputClass + ' mt-1.5'} style={inputStyle} />
          </label>
          <div className="flex flex-wrap gap-2">
            {SEVERITIES.map((s, i) => (
              <label key={s} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-sm has-[:checked]:font-semibold" style={{ borderColor: NOTICE_TONE[s].border, background: NOTICE_TONE[s].bg, color: NOTICE_TONE[s].fg }}>
                <input type="radio" name="severity" value={s} defaultChecked={i === 0} className="accent-current" />
                {NOTICE_TONE[s].emoji} {t(`tc.n_sev_${s}`)}
              </label>
            ))}
          </div>
          <button className={buttonClass + ' inline-flex min-h-[44px] items-center gap-1.5'} style={buttonStyle}><Megaphone size={16} /> {t('tc.n_publish')}</button>
        </form>

        <section className="space-y-2">
          <h2 className="text-sm font-medium text-gray-500">{t('tc.n_active')}</h2>
          {active.length === 0 ? (
            <p className="rounded-xl border p-6 text-center text-sm text-gray-500" style={surface}>{t('tc.n_none')}</p>
          ) : (
            active.map((n) => (
              <div key={n.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4" style={{ background: NOTICE_TONE[n.severity].bg, borderColor: NOTICE_TONE[n.severity].border }}>
                <div className="min-w-0">
                  <p className="font-semibold" style={{ color: NOTICE_TONE[n.severity].fg }}>{NOTICE_TONE[n.severity].emoji} {n.title}</p>
                  <p className="text-xs text-gray-500">
                    {[n.area, n.until_at ? t('tc.n_until_short', { t: fmtAlmaty(n.until_at) }) : null, fmtAlmaty(n.created_at)].filter(Boolean).join(' · ')}
                  </p>
                  {n.body && <p className="mt-1 text-sm">{n.body}</p>}
                </div>
                <form action={resolve}>
                  <input type="hidden" name="id" value={n.id} />
                  <button className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white" style={{ background: '#16803D' }}><Check size={15} /> {t('tc.n_resolve')}</button>
                </form>
              </div>
            ))
          )}
        </section>

        {past.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-medium text-gray-500">{t('tc.n_past')}</h2>
            <ul className="divide-y rounded-xl border" style={surface}>
              {past.map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0 truncate">{NOTICE_TONE[n.severity].emoji} {n.title}{n.area ? ` · ${n.area}` : ''}</span>
                  <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(n.created_at)}{n.resolved_at ? ` → ${fmtAlmaty(n.resolved_at)}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  )
}
