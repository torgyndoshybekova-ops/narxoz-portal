'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Brain, Lock, CalendarClock, MapPin } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { PSYCH_TOPICS, fmtAlmaty, surface, type PsychStatus, type PsychTopic } from '@/lib/health'

type Item = { id: string; topic: PsychTopic; message: string | null; preferred: string | null; anonymous: boolean; status: PsychStatus; slot_at: string | null; place: string | null; created_at: string }

export default function PsychBooking({ items }: { items: Item[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [topic, setTopic] = useState<PsychTopic>('stress')
  const [message, setMessage] = useState('')
  const [preferred, setPreferred] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function send() {
    setErr('')
    setBusy(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    const { error } = await sb.from('psych_requests').insert({
      student_id: user?.id, topic, message: message.trim() || null, preferred: preferred.trim() || null, anonymous,
    })
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setMessage('')
    setPreferred('')
    router.refresh()
  }

  async function cancel(id: string) {
    const { error } = await createClient().rpc('psych_cancel', { p_id: id })
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#0E7490' }}>
          <Brain size={22} />
        </div>
        <h1 className="font-display text-2xl font-bold">{t('hl.p_title')}</h1>
      </div>
      <p className="flex items-start gap-2 rounded-lg border p-3 text-sm" style={{ borderColor: 'rgba(14,116,144,.35)', background: 'rgba(14,116,144,.07)', color: '#0E7490' }}>
        <Lock size={15} className="mt-0.5 shrink-0" /> {t('hl.p_sub')}
      </p>

      <section className="space-y-4 rounded-xl border p-5" style={surface}>
        <div>
          <p className="mb-1.5 text-sm font-medium">{t('hl.p_topic')}</p>
          <div className="flex flex-wrap gap-2">
            {PSYCH_TOPICS.map((k) => (
              <button key={k} type="button" onClick={() => setTopic(k)} aria-pressed={topic === k}
                className="rounded-full border px-3 py-1.5 text-sm"
                style={{ borderColor: topic === k ? '#0E7490' : 'var(--color-border)', background: topic === k ? 'rgba(14,116,144,.1)' : 'transparent', color: topic === k ? '#0E7490' : undefined }}>
                {t(`hl.t_${k}`)}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-sm font-medium">
          {t('hl.p_msg')}
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={3} className={`${inputClass} mt-1.5`} style={inputStyle} />
        </label>
        <label className="block text-sm font-medium">
          {t('hl.p_pref')}
          <input value={preferred} onChange={(e) => setPreferred(e.target.value)} maxLength={200} placeholder={t('hl.p_pref_ph')} className={`${inputClass} mt-1.5`} style={inputStyle} />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>{t('hl.p_anon')}<span className="block text-xs text-gray-500">{t('hl.p_anon_hint')}</span></span>
        </label>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button type="button" onClick={send} disabled={busy} className="w-full rounded-md px-4 py-3 text-sm font-medium text-white disabled:opacity-60 sm:w-auto" style={{ background: '#0E7490' }}>
          {t('hl.p_send')}
        </button>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.p_mine')}</h2>
        {items.length === 0 ? (
          <p className="text-sm text-gray-500">{t('hl.p_none')}</p>
        ) : (
          <ul className="space-y-2">
            {items.map((r) => (
              <li key={r.id} className="space-y-1 rounded-xl border p-4 text-sm" style={surface}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{t(`hl.t_${r.topic}`)}{r.anonymous ? ' · 🔒' : ''}</span>
                  <span className="text-xs text-gray-500">{t(`hl.ps_${r.status}`)}</span>
                </div>
                {r.status === 'scheduled' && r.slot_at && (
                  <p className="flex flex-wrap items-center gap-3" style={{ color: '#0E7490' }}>
                    <span className="inline-flex items-center gap-1"><CalendarClock size={14} /> {fmtAlmaty(r.slot_at)}</span>
                    {r.place && <span className="inline-flex items-center gap-1"><MapPin size={14} /> {r.place}</span>}
                  </p>
                )}
                {(r.status === 'new' || r.status === 'scheduled') && (
                  <button type="button" onClick={() => cancel(r.id)} className="text-xs text-gray-500 hover:underline">{t('hl.p_cancel')}</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
