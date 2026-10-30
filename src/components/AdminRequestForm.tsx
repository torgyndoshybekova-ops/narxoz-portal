'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Send } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

export type MyRequest = { id: string; subject: string; status: string; created_at: string }

export default function AdminRequestForm({ userId, requests }: { userId: string; requests: MyRequest[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMsg(null)
    const { error } = await createClient().from('admin_requests').insert({
      user_id: userId,
      subject: subject.trim(),
      body: body.trim(),
    })
    setBusy(false)
    if (error) {
      setMsg({ ok: false, text: t('adm.91', { message: dbMsg(error.message, t) }) })
      return
    }
    setSubject('')
    setBody('')
    setMsg({ ok: true, text: t('adm.92') })
    router.refresh()
  }

  return (
    <div className="rounded-lg border p-4 sm:p-5 space-y-3" style={cardStyle}>
      <div>
        <h2 className="font-semibold">{t('adm.93')}</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          {t('adm.94')}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input
          className={inputClass}
          style={inputStyle}
          placeholder={t('adm.95')}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          minLength={3}
          maxLength={120}
          required
        />
        <textarea
          className={inputClass}
          style={inputStyle}
          placeholder={t('adm.96')}
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          minLength={5}
          maxLength={2000}
          required
        />
        <button className={`${buttonClass} inline-flex items-center gap-2 disabled:opacity-60`} style={buttonStyle} disabled={busy}>
          <Send size={15} /> {busy ? t('adm.97') : t('adm.98')}
        </button>
        {msg && <p className="text-sm" style={{ color: msg.ok ? '#2E7D32' : '#C62828' }}>{msg.text}</p>}
      </form>

      {requests.length > 0 && (
        <ul className="divide-y border-t pt-1" style={{ borderColor: 'var(--color-border)' }}>
          {requests.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="truncate">{r.subject}</span>
              <span
                className="shrink-0 text-xs px-2 py-0.5 rounded-full"
                style={{
                  background: r.status === 'answered' ? '#E8F5E9' : 'var(--color-bg)',
                  color: r.status === 'answered' ? '#2E7D32' : '#8A8681',
                }}
              >
                {r.status === 'answered' ? t('adm.81') : t('adm.99')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
