import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { applied, done, failed } from '@/lib/feedback'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { fmtAlmaty, surface } from '@/lib/health'
import { ITEM_EMOJI, JANITOR_VIEW, SUPPLY_ITEMS, type CleaningReport } from '@/lib/cleaning'
import { BrushCleaning, Check, ShoppingCart, Sparkles } from 'lucide-react'

const BACK = '/janitor'
const COLS = 'id, type, item, place, note, status, created_at, done_at, created_by'

async function staff(roles: readonly string[]) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!roles.includes(data?.role ?? '')) redirect('/dashboard')
  return supabase
}

// уборщик: «убрано» (сразу в журнал)
async function markCleaned(fd: FormData) {
  'use server'
  const supabase = await staff(['janitor', 'admin'])
  const place = String(fd.get('place') || '').trim().slice(0, 60)
  const note = String(fd.get('note') || '').trim().slice(0, 300) || null
  if (!place) failed(BACK, 'fb.error')
  const { error } = await supabase.from('cleaning_reports').insert({ type: 'cleaned', item: 'cleaning', place, note })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, 'fb.cl_cleaned')
}

// уборщик: «нужна закупка» — уходит администратору и завучу
async function askSupply(fd: FormData) {
  'use server'
  const supabase = await staff(['janitor', 'admin'])
  const raw = String(fd.get('item') || '')
  const item = (SUPPLY_ITEMS as readonly string[]).includes(raw) ? raw : 'other'
  const note = String(fd.get('note') || '').trim().slice(0, 300) || null
  const { error } = await supabase.from('cleaning_reports').insert({ type: 'supply', item, note })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, 'fb.cl_supply')
}

// закрыть заявку (уборщик/админ) или закупку (админ/завуч/директор) — права проверяет база
async function close(fd: FormData) {
  'use server'
  const supabase = await staff(JANITOR_VIEW)
  const id = String(fd.get('id') || '')
  applied(BACK, await supabase.from('cleaning_reports').update({ status: 'done' }).eq('id', id).eq('status', 'open').select('id'))
  revalidatePath(BACK)
  done(BACK, 'fb.cl_done')
}

export default async function JanitorPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!(JANITOR_VIEW as readonly string[]).includes(profile.role)) redirect('/dashboard')
  const isJanitor = profile.role === 'janitor' || profile.role === 'admin'
  const canBuy = ['admin', 'deputy', 'director'].includes(profile.role)

  const { data } = await supabase.from('cleaning_reports').select(COLS).order('created_at', { ascending: false }).limit(80)
  const all = (data || []) as CleaningReport[]
  const requests = all.filter((r) => r.type === 'request' && r.status === 'open')
  const supplies = all.filter((r) => r.type === 'supply' && r.status === 'open')
  const log = all.filter((r) => r.status === 'done').slice(0, 15)
  const item = (r: CleaningReport) => `${ITEM_EMOJI[r.item]} ${t(`cl.i_${r.item}` as 'cl.i_other')}`

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#0E7490' }}>
            <BrushCleaning size={22} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">{t('cl.title')}</h1>
            <p className="text-sm text-gray-500">{t('cl.hint')}</p>
          </div>
        </div>

        {/* заявки от студентов и сотрудников */}
        <section className="space-y-2">
          <h2 className="font-semibold">{t('cl.requests')} {requests.length > 0 && <span className="text-gray-500">· {requests.length}</span>}</h2>
          {requests.length === 0 && <p className="rounded-xl border p-4 text-sm text-gray-500" style={surface}>{t('cl.no_requests')}</p>}
          {requests.map((r) => (
            <div key={r.id} id={`cl-${r.id}`} className="flex items-center gap-3 rounded-xl border p-3" style={surface}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{item(r)} · {r.place}</p>
                <p className="text-xs text-gray-500">{r.note ? `${r.note} · ` : ''}{fmtAlmaty(r.created_at)}</p>
              </div>
              {isJanitor && (
                <form action={close}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-white" style={{ background: '#15803D' }}>
                    <Check size={15} /> {t('cl.done')}
                  </button>
                </form>
              )}
            </div>
          ))}
        </section>

        {isJanitor && (
          <div className="grid gap-4 sm:grid-cols-2">
            {/* отметить уборку */}
            <form action={markCleaned} className="space-y-2.5 rounded-xl border p-4" style={surface}>
              <p className="flex items-center gap-2 font-semibold"><Sparkles size={16} /> {t('cl.cleaned_title')}</p>
              <input name="place" required maxLength={60} placeholder={t('cl.place_ph')} aria-label={t('cl.place')} className={inputClass} style={inputStyle} />
              <input name="note" maxLength={300} placeholder={t('cl.note_ph')} aria-label={t('cl.note')} className={inputClass} style={inputStyle} />
              <button className={buttonClass + ' w-full'} style={buttonStyle}>{t('cl.cleaned_btn')}</button>
            </form>
            {/* нужна закупка */}
            <form action={askSupply} className="space-y-2.5 rounded-xl border p-4" style={surface}>
              <p className="flex items-center gap-2 font-semibold"><ShoppingCart size={16} /> {t('cl.supply_title')}</p>
              <select name="item" defaultValue="paper" aria-label={t('cl.supply_what')} className={inputClass} style={inputStyle}>
                {SUPPLY_ITEMS.map((i) => <option key={i} value={i}>{ITEM_EMOJI[i]} {t(`cl.i_${i}` as 'cl.i_other')}</option>)}
              </select>
              <input name="note" maxLength={300} placeholder={t('cl.supply_ph')} aria-label={t('cl.note')} className={inputClass} style={inputStyle} />
              <button className={buttonClass + ' w-full'} style={buttonStyle}>{t('cl.supply_btn')}</button>
            </form>
          </div>
        )}

        {/* закупки: видит уборщик (свои просьбы) и администрация (может отметить «куплено») */}
        <section className="space-y-2">
          <h2 className="font-semibold">{t('cl.supplies')}</h2>
          {supplies.length === 0 && <p className="rounded-xl border p-4 text-sm text-gray-500" style={surface}>{t('cl.no_supplies')}</p>}
          {supplies.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border p-3" style={surface}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{item(r)}</p>
                <p className="text-xs text-gray-500">{r.note ? `${r.note} · ` : ''}{fmtAlmaty(r.created_at)}</p>
              </div>
              {canBuy && (
                <form action={close}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
                    <Check size={15} /> {t('cl.bought')}
                  </button>
                </form>
              )}
            </div>
          ))}
        </section>

        {/* журнал: убрано и выполненные заявки */}
        <section className="space-y-2">
          <h2 className="font-semibold">{t('cl.log')}</h2>
          {log.length === 0 && <p className="text-sm text-gray-500">{t('cl.no_log')}</p>}
          <ul className="divide-y rounded-xl border" style={surface}>
            {log.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{item(r)}{r.place ? ` · ${r.place}` : ''}</span>
                <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(r.done_at || r.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  )
}
