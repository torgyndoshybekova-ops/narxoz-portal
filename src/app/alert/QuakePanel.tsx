'use client'

// Автотревога о землетрясении: статус проверки (USGS + EMSC раз в минуту), пороги, журнал землетрясений рядом, тест.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, Save, FlaskConical, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'
import { fmtAlmaty, surface } from '@/lib/health'

export type QuakeSettings = {
  enabled: boolean; lat: number; lon: number
  near_km: number; near_mag: number; mid_km: number; mid_mag: number; far_km: number; far_mag: number
  last_poll_at: string | null; last_ok_at: string | null
}
export type QuakeEvent = { id: string; source: string; mag: number; region: string | null; happened_at: string; distance_km: number; alerted: boolean }

export default function QuakePanel({ settings, events, canEdit, canTest, now }: {
  settings: QuakeSettings | null; events: QuakeEvent[]; canEdit: boolean; canTest: boolean; now: number
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [s, setS] = useState<QuakeSettings | null>(settings)
  const [busy, setBusy] = useState(false)
  if (!s) return null
  // проверка «живая», если за последние 3 минуты был ответ от служб
  const live = !!s.last_ok_at && now - new Date(s.last_ok_at).getTime() < 3 * 60_000
  const polling = !!s.last_poll_at && now - new Date(s.last_poll_at).getTime() < 3 * 60_000

  async function save() {
    if (!s) return
    setBusy(true)
    const { error } = await createClient().from('quake_settings').update({
      enabled: s.enabled, lat: s.lat, lon: s.lon, near_km: s.near_km, near_mag: s.near_mag, mid_km: s.mid_km, mid_mag: s.mid_mag, far_km: s.far_km, far_mag: s.far_mag,
      updated_at: new Date().toISOString(),
    }).eq('id', 1)
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    notify(t('qk.saved'))
    router.refresh()
  }
  async function test() {
    if (!confirm(t('qk.test_q'))) return
    setBusy(true)
    const { error } = await createClient().rpc('quake_test')
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    router.refresh()
  }
  const num = (k: keyof QuakeSettings, step = 1) => (
    <input type="number" step={step} value={Number(s[k])} disabled={!canEdit}
      onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })}
      className="w-20 rounded-md border bg-transparent px-2 py-1.5 text-sm disabled:opacity-70" style={{ borderColor: 'var(--color-border)' }} />
  )

  return (
    <section className="space-y-4 rounded-2xl border p-5" style={surface}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><Activity size={18} className="text-red-600" /> {t('qk.title')}</h2>
          <p className="mt-1 text-xs text-gray-500">{t('qk.hint')}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
          style={!s.enabled ? { background: 'var(--color-bg)' } : live ? { background: 'rgba(22,128,61,.12)', color: '#15803D' } : polling ? { background: 'rgba(217,119,6,.12)', color: '#B45309' } : { background: 'rgba(220,38,38,.1)', color: '#B91C1C' }}>
          <span className={`h-2 w-2 rounded-full ${s.enabled && live ? 'animate-pulse' : ''}`} style={{ background: 'currentColor' }} />
          {!s.enabled ? t('qk.off') : live ? t('qk.live') : polling ? t('qk.waiting') : t('qk.not_running')}
        </span>
      </div>

      <p className="rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--color-bg)' }}>⚠️ {t('qk.after_not_before')}</p>

      <div className="space-y-2 text-sm">
        <p className="font-medium">{t('qk.rules')}</p>
        {([['near_km', 'near_mag'], ['mid_km', 'mid_mag'], ['far_km', 'far_mag']] as const).map(([km, mag]) => (
          <p key={km} className="flex flex-wrap items-center gap-2">
            {t('qk.within')} {num(km, 10)} {t('qk.km')} — {t('qk.from_mag')} {num(mag, 0.1)}
          </p>
        ))}
        <p className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          {t('qk.point')}: {num('lat', 0.0001)} {num('lon', 0.0001)}
        </p>
        {canEdit && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} className="h-4 w-4" />
            {t('qk.enabled')}
          </label>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {canEdit && (
            <button type="button" onClick={save} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-60" style={{ borderColor: 'var(--color-border)' }}>
              <Save size={15} /> {t('qk.save')}
            </button>
          )}
          {canTest && (
            <button type="button" onClick={test} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: '#D97706' }}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <FlaskConical size={15} />} {t('qk.test')}
            </button>
          )}
        </div>
        <p className="text-xs text-gray-500">
          {t('qk.sources')}{s.last_ok_at ? ` · ${t('qk.last_ok', { t: fmtAlmaty(s.last_ok_at) })}` : ''}
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium">{t('qk.recent')}</p>
        {!events.length ? (
          <p className="text-sm text-gray-500">{t('qk.none')}</p>
        ) : (
          <ul className="divide-y rounded-xl border text-sm" style={{ borderColor: 'var(--color-border)' }}>
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">
                  <b style={{ color: e.mag >= 5 ? '#B91C1C' : undefined }}>M{e.mag}</b> · {e.distance_km} {t('qk.km')}{e.region ? ` · ${e.region}` : ''}
                  {e.alerted && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{t('qk.alerted')}</span>}
                </span>
                <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(e.happened_at)} · {e.source.toUpperCase()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
