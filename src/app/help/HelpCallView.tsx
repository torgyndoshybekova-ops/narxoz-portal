'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Siren, Phone, X, CheckCircle2, Footprints, MapPin } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { HELP_ACTIVE, HELP_KINDS, KIND_EMOJI, fmtAlmaty, surface, type HelpCall, type HelpKind } from '@/lib/health'

const STEP: Record<string, number> = { new: 0, accepted: 1, arrived: 2, closed: 3 }

export default function HelpCallView({ me, allowed, calls }: { me: string; allowed: boolean; calls: HelpCall[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [room, setRoom] = useState('')
  const [kind, setKind] = useState<HelpKind>('pain')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // «сейчас» для подписи «N мин назад» — обновляется раз в 30 секунд
  const [now, setNow] = useState(() => Date.now())
  const active = calls.find((c) => HELP_ACTIVE.includes(c.status))
  const past = calls.filter((c) => c !== active)

  // статус своего вызова обновляется сам (медсестра нажала «Иду» / «На месте»)
  useEffect(() => {
    const sb = createClient()
    const ch = sb
      .channel(`help-${me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'help_calls', filter: `created_by=eq.${me}` }, () => router.refresh())
      .subscribe()
    const iv = setInterval(() => setNow(Date.now()), 30_000) // «N мин назад»
    return () => {
      sb.removeChannel(ch)
      clearInterval(iv)
    }
  }, [me, router])

  async function send() {
    setErr('')
    if (!room.trim()) return setErr(t('hl.need_room'))
    setBusy(true)
    const { error } = await createClient().rpc('help_call_create', { p_room: room.trim(), p_kind: kind, p_note: note.trim() || null })
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setNote('')
    router.refresh()
  }

  async function cancel(id: string) {
    if (!confirm(t('hl.cancel_q'))) return
    const { error } = await createClient().rpc('help_call_cancel', { p_id: id })
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  const mins = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#DC2626' }}>
          <Siren size={22} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('hl.call_title')}</h1>
          <p className="text-sm text-gray-500">{t('hl.call_sub')}</p>
        </div>
      </div>

      <a href="tel:103" className="flex items-start gap-2 rounded-lg border p-3 text-sm" style={{ borderColor: '#FCA5A5', background: 'rgba(220,38,38,.07)', color: '#B91C1C' }}>
        <Phone size={16} className="mt-0.5 shrink-0" /> {t('hl.emergency')}
      </a>

      {!allowed && <div className="rounded-lg border p-4 text-sm text-gray-600" style={surface}>{t('hl.not_allowed')}</div>}

      {allowed && active && (
        <section className="space-y-4 rounded-xl border-2 p-5" style={{ borderColor: '#DC2626', background: 'var(--color-surface)' }}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">{t('hl.active')}</h2>
            <span className="text-xs text-gray-500">{t('hl.waited', { m: mins(active.created_at) })}</span>
          </div>
          <p className="flex items-center gap-2 text-sm">
            <MapPin size={15} /> {active.room} · {KIND_EMOJI[active.kind]} {t(`hl.k_${active.kind}`)}
          </p>
          {/* шаги: ждёт → идёт → на месте */}
          <ol className="grid grid-cols-3 gap-2 text-center text-xs">
            {(['new', 'accepted', 'arrived'] as const).map((s, i) => {
              const on = STEP[active.status] >= i
              const Icon = i === 0 ? Siren : i === 1 ? Footprints : CheckCircle2
              return (
                <li key={s} className={`rounded-lg border px-2 py-3 ${on && STEP[active.status] === i ? 'help-pulse' : ''}`}
                  style={{ borderColor: on ? '#DC2626' : 'var(--color-border)', background: on ? 'rgba(220,38,38,.08)' : 'transparent', color: on ? '#B91C1C' : undefined }}>
                  <Icon size={18} className="mx-auto mb-1" />
                  {t(`hl.s_${s}`)}
                </li>
              )
            })}
          </ol>
          {active.status !== 'arrived' && (
            <button type="button" onClick={() => cancel(active.id)} className="inline-flex items-center gap-1.5 text-sm text-gray-500 underline-offset-2 hover:underline">
              <X size={14} /> {t('hl.cancel')}
            </button>
          )}
        </section>
      )}

      {allowed && !active && (
        <section className="space-y-4 rounded-xl border p-5" style={surface}>
          <label className="block text-sm font-medium">
            {t('hl.room')}
            <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={40} placeholder={t('hl.room_ph')} className={`${inputClass} mt-1.5`} style={inputStyle} />
          </label>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('hl.what')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {HELP_KINDS.map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className="rounded-lg border px-3 py-2.5 text-left text-sm"
                  style={{ borderColor: kind === k ? '#DC2626' : 'var(--color-border)', background: kind === k ? 'rgba(220,38,38,.08)' : 'transparent' }}>
                  {KIND_EMOJI[k]} {t(`hl.k_${k}`)}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm font-medium">
            {t('hl.note')}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={`${inputClass} mt-1.5`} style={inputStyle} />
          </label>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button type="button" onClick={send} disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-4 text-lg font-semibold text-white disabled:opacity-60"
            style={{ background: '#DC2626' }}>
            <Siren size={22} /> {t('hl.send')}
          </button>
        </section>
      )}
      {allowed && active && err && <p className="text-sm text-red-600">{err}</p>}

      {past.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.history')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {past.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate">{KIND_EMOJI[c.kind]} {c.room} · {t(`hl.k_${c.kind}`)}{c.outcome ? ` — ${c.outcome}` : ''}</span>
                <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(c.created_at)} · {t(`hl.s_${c.status}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
