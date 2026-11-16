'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Brain, Lock, CalendarClock, MapPin } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { almatyNowInput } from '@/lib/dates'
import { fmtAlmaty, surface, type PsychStatus, type PsychTopic } from '@/lib/health'

export type InboxItem = {
  id: string; created_at: string; topic: PsychTopic; message: string | null; preferred: string | null; anonymous: boolean
  status: PsychStatus; slot_at: string | null; place: string | null; student_id: string | null; student_name: string | null; group_name: string | null; note: string | null
}

// datetime-local ждёт местное время; считаем по Алматы (UTC+5), чтобы не зависеть от часового пояса устройства
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16) : '')
const fromLocalInput = (v: string) => new Date(v + ':00+05:00').toISOString()

function Item({ r, me }: { r: InboxItem; me: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const [when, setWhen] = useState(toLocalInput(r.slot_at))
  const [place, setPlace] = useState(r.place || '')
  const [note, setNote] = useState(r.note || '')
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)
  const open = r.status === 'new' || r.status === 'scheduled'

  async function call(fn: string, args: Record<string, unknown>) {
    setErr('')
    const { error } = await createClient().rpc(fn, args)
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }
  async function schedule() {
    if (!when) return setErr(t('hl.pi_need_time'))
    if (when < almatyNowInput()) return setErr(t('hl.pi_past'))
    await call('psych_schedule', { p_id: r.id, p_slot: fromLocalInput(when), p_place: place.trim() || null })
  }
  async function saveNote() {
    setErr('')
    const sb = createClient()
    const { error } = note.trim()
      ? await sb.from('psych_notes').upsert({ request_id: r.id, note: note.trim(), author_id: me, updated_at: new Date().toISOString() })
      : await sb.from('psych_notes').delete().eq('request_id', r.id)
    if (error) return setErr(dbMsg(error.message, t))
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <li className="space-y-3 rounded-xl border p-4" style={surface}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            {r.anonymous ? <span className="inline-flex items-center gap-1"><Lock size={14} /> {t('hl.pi_anon')}</span> : r.student_name || '—'}
            {r.group_name ? <span className="font-normal text-gray-500"> · {r.group_name}</span> : null}
          </p>
          <p className="text-sm" style={{ color: '#0E7490' }}>{t(`hl.t_${r.topic}`)}</p>
        </div>
        <span className="text-xs text-gray-500">{fmtAlmaty(r.created_at)} · {t(`hl.ps_${r.status}`)}</span>
      </div>
      {r.message && <p className="whitespace-pre-wrap text-sm">{r.message}</p>}
      {r.preferred && <p className="text-xs text-gray-500">{t('hl.pi_pref', { v: r.preferred })}</p>}
      {r.status === 'scheduled' && r.slot_at && (
        <p className="flex flex-wrap gap-3 text-sm font-medium">
          <span className="inline-flex items-center gap-1"><CalendarClock size={14} /> {fmtAlmaty(r.slot_at)}</span>
          {r.place && <span className="inline-flex items-center gap-1"><MapPin size={14} /> {r.place}</span>}
        </p>
      )}
      {open && (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input type="datetime-local" value={when} min={almatyNowInput()} onChange={(e) => setWhen(e.target.value)} aria-label={t('hl.pi_when')} className={inputClass} style={inputStyle} />
          <input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={100} placeholder={t('hl.pi_place_ph')} aria-label={t('hl.pi_place')} className={inputClass} style={inputStyle} />
          <button type="button" onClick={schedule} className="rounded-md px-4 py-2.5 text-sm font-medium text-white" style={{ background: '#0E7490' }}>
            {t(r.status === 'scheduled' ? 'hl.pi_reschedule' : 'hl.pi_schedule')}
          </button>
        </div>
      )}
      {open && (
        <div className="flex gap-3 text-sm">
          <button type="button" onClick={() => call('psych_set_status', { p_id: r.id, p_status: 'done' })} className="text-green-700 hover:underline">✓ {t('hl.pi_done')}</button>
          <button type="button" onClick={() => call('psych_set_status', { p_id: r.id, p_status: 'cancelled' })} className="text-gray-500 hover:underline">{t('hl.pi_cancel')}</button>
        </div>
      )}
      <details className="text-sm" open={!!r.note}>
        <summary className="cursor-pointer text-gray-500">{t('hl.pi_note')}</summary>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} rows={3} className={`${inputClass} mt-2`} style={inputStyle} />
        <button type="button" onClick={saveNote} className="mt-1 text-sm hover:underline" style={{ color: '#0E7490' }}>{saved ? '✓' : t('hl.pi_save_note')}</button>
      </details>
      {err && <p className="text-sm text-red-600">{err}</p>}
    </li>
  )
}

export default function PsychInbox({ me, items }: { me: string; items: InboxItem[] }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'open' | 'closed'>('open')
  const open = items.filter((r) => r.status === 'new' || r.status === 'scheduled')
  const closed = items.filter((r) => r.status === 'done' || r.status === 'cancelled')
  const list = tab === 'open' ? open : closed

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#0E7490' }}>
          <Brain size={22} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('hl.pi_title')}</h1>
          <p className="text-sm text-gray-500">{t('hl.pi_sub')}</p>
        </div>
      </div>
      <div className="inline-flex rounded-lg border p-1" style={{ borderColor: 'var(--color-border)' }}>
        {(['open', 'closed'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)} className="rounded-md px-3 py-1.5 text-sm"
            style={tab === k ? { background: '#0E7490', color: '#fff' } : undefined}>
            {t(k === 'open' ? 'hl.pi_open' : 'hl.pi_closed')} · {(k === 'open' ? open : closed).length}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-gray-500" style={surface}>{t('hl.pi_none')}</div>
      ) : (
        <ul className="space-y-3">{list.map((r) => <Item key={r.id} r={r} me={me} />)}</ul>
      )}
    </div>
  )
}
