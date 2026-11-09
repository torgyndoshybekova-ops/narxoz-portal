'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Siren, MapPin, Radio } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { HELP_ACTIVE, KIND_EMOJI, fmtAlmaty, fmtAlmatyHM, surface, type HelpCall } from '@/lib/health'

export default function NurseCalls({ calls }: { calls: HelpCall[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [err, setErr] = useState('')
  const [closing, setClosing] = useState<string | null>(null)
  const [outcome, setOutcome] = useState('')
  // «сейчас» для подписи «N мин назад» — обновляется раз в 30 секунд
  const [now, setNow] = useState(() => Date.now())
  const active = calls.filter((c) => HELP_ACTIVE.includes(c.status)).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const recent = calls.filter((c) => !HELP_ACTIVE.includes(c.status)).slice(0, 20)
  const seen = useRef(new Set(active.map((c) => c.id)))

  // новые вызовы появляются сами; на новый — вибрация телефона (если поддерживается)
  useEffect(() => {
    const sb = createClient()
    const ch = sb
      .channel('nurse-calls')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'help_calls' }, () => router.refresh())
      .subscribe()
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      sb.removeChannel(ch)
      clearInterval(iv)
    }
  }, [router])
  useEffect(() => {
    const fresh = active.filter((c) => !seen.current.has(c.id))
    if (fresh.length && 'vibrate' in navigator) navigator.vibrate?.([200, 100, 200])
    fresh.forEach((c) => seen.current.add(c.id))
  }, [active])

  async function step(id: string, status: 'accepted' | 'arrived' | 'closed') {
    setErr('')
    const { error } = await createClient().rpc('help_call_update', { p_id: id, p_status: status, p_outcome: status === 'closed' ? outcome.trim() || null : null })
    if (error) return setErr(dbMsg(error.message, t))
    setClosing(null)
    setOutcome('')
    router.refresh()
  }

  const mins = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#DC2626' }}>
            <Siren size={22} />
          </div>
          <h1 className="font-display text-2xl font-bold">{t('hl.n_active')}</h1>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-gray-500"><Radio size={13} className="text-green-600" /> {t('hl.n_live')}</span>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}

      {active.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-gray-500" style={surface}>{t('hl.n_none')}</div>
      ) : (
        <ul className="space-y-3">
          {active.map((c) => (
            <li key={c.id} className={`space-y-3 rounded-xl border-2 p-4 ${c.status === 'new' ? 'help-pulse' : ''}`}
              style={{ borderColor: c.status === 'new' ? '#DC2626' : '#F59E0B', background: 'var(--color-surface)' }}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-lg font-semibold"><MapPin size={17} /> {c.room}</p>
                  <p className="text-sm">{KIND_EMOJI[c.kind]} {t(`hl.k_${c.kind}`)}{c.note ? ` — ${c.note}` : ''}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {t('hl.n_by', { name: c.caller || '—' })}{c.group ? ` · ${c.group}` : ''} · {fmtAlmatyHM(c.created_at)} ({t('hl.waited', { m: mins(c.created_at) })})
                  </p>
                </div>
                <span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: 'rgba(220,38,38,.1)', color: '#B91C1C' }}>{t(`hl.s_${c.status}`)}</span>
              </div>
              {closing === c.id ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input value={outcome} onChange={(e) => setOutcome(e.target.value)} maxLength={500} placeholder={t('hl.n_outcome')} className={inputClass} style={inputStyle} autoFocus />
                  <button type="button" onClick={() => step(c.id, 'closed')} className="rounded-md px-4 py-2.5 text-sm font-medium text-white" style={{ background: '#16803D' }}>{t('hl.n_close')}</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {c.status === 'new' && (
                    <button type="button" onClick={() => step(c.id, 'accepted')} className="flex-1 rounded-md px-4 py-3 text-sm font-semibold text-white sm:flex-none" style={{ background: '#DC2626' }}>🏃 {t('hl.n_accept')}</button>
                  )}
                  {c.status === 'accepted' && (
                    <button type="button" onClick={() => step(c.id, 'arrived')} className="flex-1 rounded-md px-4 py-3 text-sm font-semibold text-white sm:flex-none" style={{ background: '#D97706' }}>📍 {t('hl.n_arrived')}</button>
                  )}
                  <button type="button" onClick={() => setClosing(c.id)} className="rounded-md border px-4 py-3 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('hl.n_close')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {recent.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.n_recent')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {recent.map((c) => (
              <li key={c.id} className="px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate">{KIND_EMOJI[c.kind]} {c.room} · {c.caller || '—'}</span>
                  <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(c.created_at)} · {t(`hl.s_${c.status}`)}</span>
                </div>
                {c.outcome && <p className="mt-0.5 text-xs text-gray-500">{c.outcome}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
