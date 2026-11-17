import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { done, failed } from '@/lib/feedback'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { fmtAlmaty, surface } from '@/lib/health'
import { ITEM_EMOJI, REQUEST_ITEMS, type CleaningReport } from '@/lib/cleaning'
import { BrushCleaning } from 'lucide-react'

const BACK = '/janitor/report'

// любой вошедший сообщает уборщику: что и где (уведомление уходит уборщику — триггер в базе)
async function report(fd: FormData) {
  'use server'
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const raw = String(fd.get('item') || '')
  const item = (REQUEST_ITEMS as readonly string[]).includes(raw) ? raw : 'other'
  const place = String(fd.get('place') || '').trim().slice(0, 60)
  const note = String(fd.get('note') || '').trim().slice(0, 300) || null
  if (!place) failed(BACK, 'fb.cl_need_place')
  const { error } = await supabase.from('cleaning_reports').insert({ type: 'request', item, place, note })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, 'fb.cl_sent')
}

export default async function CleaningReportPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role === 'janitor') redirect('/janitor')

  const { data } = await supabase.from('cleaning_reports').select('id, type, item, place, note, status, created_at, done_at, created_by')
    .eq('created_by', user.id).eq('type', 'request').order('created_at', { ascending: false }).limit(10)
  const mine = (data || []) as CleaningReport[]

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#0E7490' }}>
            <BrushCleaning size={22} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">{t('cl.r_title')}</h1>
            <p className="text-sm text-gray-500">{t('cl.r_hint')}</p>
          </div>
        </div>

        <form action={report} className="space-y-3 rounded-xl border p-4" style={surface}>
          <p className="text-sm font-medium">{t('cl.r_what')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {REQUEST_ITEMS.map((i, k) => (
              <label key={i} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm has-[:checked]:border-[var(--color-primary)] has-[:checked]:font-semibold" style={{ borderColor: 'var(--color-border)' }}>
                <input type="radio" name="item" value={i} defaultChecked={k === 0} className="accent-[var(--color-primary)]" />
                <span aria-hidden>{ITEM_EMOJI[i]}</span> {t(`cl.i_${i}` as 'cl.i_other')}
              </label>
            ))}
          </div>
          <label className="block text-sm font-medium">
            {t('cl.place')}
            <input name="place" required maxLength={60} placeholder={t('cl.r_place_ph')} className={inputClass + ' mt-1.5'} style={inputStyle} />
          </label>
          <label className="block text-sm font-medium">
            {t('cl.note')}
            <input name="note" maxLength={300} placeholder={t('cl.note_ph')} className={inputClass + ' mt-1.5'} style={inputStyle} />
          </label>
          <button className={buttonClass + ' w-full min-h-[44px]'} style={buttonStyle}>{t('cl.r_send')}</button>
        </form>

        {mine.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">{t('cl.r_mine')}</h2>
            <ul className="divide-y rounded-xl border" style={surface}>
              {mine.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{ITEM_EMOJI[r.item]} {t(`cl.i_${r.item}` as 'cl.i_other')} · {r.place}</span>
                  <span className="shrink-0 text-xs" style={{ color: r.status === 'done' ? '#15803D' : 'var(--color-text-muted, #6B7280)' }}>
                    {r.status === 'done' ? `✓ ${t('cl.st_done')}` : `${t('cl.st_open')} · ${fmtAlmaty(r.created_at)}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  )
}
