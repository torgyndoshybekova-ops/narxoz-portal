'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Wrench, MapPin, Radio, ImageIcon, ThumbsUp, ThumbsDown } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { fmtAlmaty, fmtAlmatyHM, surface } from '@/lib/health'
import { TECH_ACTIVE, TECH_KIND_EMOJI, type TechTicket } from '@/lib/tech'

const BLUE = '#2563EB'

export default function TechQueue({ tickets }: { tickets: TechTicket[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [err, setErr] = useState('')
  const [closing, setClosing] = useState<{ id: string; status: 'fixed' | 'cannot_fix' } | null>(null)
  const [outcome, setOutcome] = useState('')
  const [now, setNow] = useState(() => Date.now())
  // срочные сверху, внутри — кто дольше ждёт
  const active = tickets
    .filter((c) => TECH_ACTIVE.includes(c.status))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.created_at.localeCompare(b.created_at))
  const recent = tickets.filter((c) => !TECH_ACTIVE.includes(c.status)).slice(0, 25)
  const seen = useRef(new Set(active.map((c) => c.id)))

  // новые заявки появляются сами; на новую — вибрация телефона
  useEffect(() => {
    const sb = createClient()
    const ch = sb
      .channel('tech-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tech_tickets' }, () => router.refresh())
      .subscribe()
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      sb.removeChannel(ch)
      clearInterval(iv)
    }
  }, [router])
  useEffect(() => {
    const fresh = active.filter((c) => !seen.current.has(c.id))
    if (fresh.length && 'vibrate' in navigator) navigator.vibrate?.(fresh.some((c) => c.urgent) ? [300, 100, 300, 100, 300] : [200, 100, 200])
    fresh.forEach((c) => seen.current.add(c.id))
  }, [active])

  async function step(id: string, status: 'accepted' | 'arrived' | 'fixed' | 'cannot_fix') {
    setErr('')
    const closingNow = status === 'fixed' || status === 'cannot_fix'
    const { error } = await createClient().rpc('tech_ticket_update', { p_id: id, p_status: status, p_outcome: closingNow ? outcome.trim() || null : null })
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
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: BLUE }}>
            <Wrench size={22} />
          </div>
          <h1 className="font-display text-2xl font-bold">{t('tc.q_title')}</h1>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-gray-500"><Radio size={13} className="text-green-600" /> {t('tc.q_live')}</span>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}

      {active.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-gray-500" style={surface}>{t('tc.q_none')}</div>
      ) : (
        <ul className="space-y-3">
          {active.map((c) => {
            const color = c.urgent ? '#DC2626' : c.status === 'new' ? BLUE : '#F59E0B'
            return (
              <li key={c.id} className={`space-y-3 rounded-xl border-2 p-4 ${c.status === 'new' ? 'help-pulse' : ''}`} style={{ borderColor: color, background: 'var(--color-surface)' }}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-lg font-semibold">
                      <MapPin size={17} /> {c.room}
                      {c.urgent && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">{t('tc.q_urgent')}</span>}
                    </p>
                    <p className="text-sm">
                      {TECH_KIND_EMOJI[c.kind]} {t(`tc.k_${c.kind}`)}{c.equipment ? ` · ${c.equipment}` : ''}{c.note ? ` — ${c.note}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      {t('tc.q_by', { name: c.caller || '—' })}{c.group ? ` · ${c.group}` : ''} · {fmtAlmatyHM(c.created_at)} ({t('tc.waited', { m: mins(c.created_at) })})
                    </p>
                    {c.photo && (
                      <a href={c.photo} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium" style={{ color: BLUE }}>
                        <ImageIcon size={13} /> {t('tc.q_photo')}
                      </a>
                    )}
                  </div>
                  <span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: 'rgba(37,99,235,.1)', color: '#1D4ED8' }}>{t(`tc.s_${c.status}`)}</span>
                </div>
                {closing?.id === c.id ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input value={outcome} onChange={(e) => setOutcome(e.target.value)} maxLength={500} placeholder={t('tc.q_outcome')} className={inputClass} style={inputStyle} autoFocus />
                    <button type="button" onClick={() => step(c.id, closing.status)} className="rounded-md px-4 py-2.5 text-sm font-medium text-white" style={{ background: closing.status === 'fixed' ? '#16803D' : '#6B7280' }}>
                      {t('tc.q_done')}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {c.status === 'new' && (
                      <button type="button" onClick={() => step(c.id, 'accepted')} className="flex-1 rounded-md px-4 py-3 text-sm font-semibold text-white sm:flex-none" style={{ background: c.urgent ? '#DC2626' : BLUE }}>🏃 {t('tc.q_accept')}</button>
                    )}
                    {c.status === 'accepted' && (
                      <button type="button" onClick={() => step(c.id, 'arrived')} className="flex-1 rounded-md px-4 py-3 text-sm font-semibold text-white sm:flex-none" style={{ background: '#D97706' }}>📍 {t('tc.q_arrived')}</button>
                    )}
                    <button type="button" onClick={() => setClosing({ id: c.id, status: 'fixed' })} className="rounded-md px-4 py-3 text-sm font-medium text-white" style={{ background: '#16803D' }}>✅ {t('tc.q_fixed')}</button>
                    <button type="button" onClick={() => setClosing({ id: c.id, status: 'cannot_fix' })} className="rounded-md border px-4 py-3 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('tc.q_cannot')}</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {recent.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('tc.q_recent')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {recent.map((c) => (
              <li key={c.id} className="px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate">{TECH_KIND_EMOJI[c.kind]} {c.room} · {c.caller || '—'}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-gray-500">
                    {c.rating === 1 && <ThumbsUp size={13} className="text-green-600" />}
                    {c.rating === -1 && <ThumbsDown size={13} className="text-red-600" />}
                    {fmtAlmaty(c.created_at)} · {t(`tc.s_${c.status}`)}
                  </span>
                </div>
                {c.outcome && <p className="mt-0.5 text-xs text-gray-500">🛠 {c.outcome}</p>}
                {c.rating_note && <p className="mt-0.5 text-xs text-gray-500">💬 {c.rating_note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
