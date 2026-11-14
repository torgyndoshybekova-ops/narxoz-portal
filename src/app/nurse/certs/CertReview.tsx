'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileHeart, ExternalLink, Check, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { CERT_TONE, fmtAlmaty, fmtDate, surface, type Cert } from '@/lib/health'

export default function CertReview({ certs }: { certs: Cert[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [note, setNote] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const pending = certs.filter((c) => c.status === 'pending').reverse()
  const done = certs.filter((c) => c.status !== 'pending').slice(0, 30)

  async function review(id: string, approve: boolean) {
    setErr('')
    setOk('')
    const n = (note[id] || '').trim()
    if (!approve && n.length < 3) return setErr(t('hl.c_reason_need'))
    setBusy(id)
    const { data, error } = await createClient().rpc('med_certificate_review', { p_id: id, p_approve: approve, p_note: n || null })
    setBusy(null)
    if (error) return setErr(dbMsg(error.message, t))
    if (approve) setOk(t('hl.c_approved_n', { n: Number(data) || 0 }))
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: 'var(--color-primary)' }}>
          <FileHeart size={22} />
        </div>
        <h1 className="font-display text-2xl font-bold">{t('hl.c_title')}</h1>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {ok && <p className="text-sm text-green-700">{ok}</p>}

      <section>
        <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.c_queue')} · {pending.length}</h2>
        {pending.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-gray-500" style={surface}>{t('hl.c_queue_none')}</div>
        ) : (
          <ul className="space-y-3">
            {pending.map((c) => (
              <li key={c.id} className="space-y-3 rounded-xl border p-4" style={surface}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{c.student || '—'}{c.group ? <span className="font-normal text-gray-500"> · {c.group}</span> : null}</p>
                    <p className="text-sm">{fmtDate(c.date_from)} – {fmtDate(c.date_to)}</p>
                    {c.note && <p className="text-sm text-gray-500">{c.note}</p>}
                    <p className="text-xs text-gray-400">{fmtAlmaty(c.created_at)}</p>
                  </div>
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                      <ExternalLink size={14} /> {t('hl.c_open')}
                    </a>
                  )}
                </div>
                <input value={note[c.id] || ''} onChange={(e) => setNote((s) => ({ ...s, [c.id]: e.target.value }))} maxLength={300}
                  placeholder={t('hl.c_reason')} className={inputClass} style={inputStyle} />
                <div className="flex gap-2">
                  <button type="button" disabled={busy === c.id} onClick={() => review(c.id, true)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60 sm:flex-none" style={{ background: '#16803D' }}>
                    <Check size={15} /> {t('hl.c_approve')}
                  </button>
                  <button type="button" disabled={busy === c.id} onClick={() => review(c.id, false)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border px-4 py-2.5 text-sm disabled:opacity-60 sm:flex-none" style={{ borderColor: 'var(--color-border)' }}>
                    <X size={15} /> {t('hl.c_reject')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.c_done')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {done.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 truncate">{c.student || '—'} · {fmtDate(c.date_from)}–{fmtDate(c.date_to)}</span>
                <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: CERT_TONE[c.status].bg, color: CERT_TONE[c.status].fg }}>
                  {t(c.status === 'approved' ? 'hl.c_approved' : 'hl.c_rejected')}
                  {c.status === 'approved' ? ` · ${t('hl.c_excused', { n: c.excused_count })}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
