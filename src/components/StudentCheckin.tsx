'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, KeyRound } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Студент: отметка на мероприятии кодом (если QR не сканируется) и значок «отмечен».
export default function StudentCheckin({ eventId, checked, points, canEnter }: { eventId: string; checked: boolean; points: number; canEnter: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)

  if (checked) {
    return (
      <p className="ai-ok ai-tone mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium">
        <CheckCircle2 size={14} /> {points > 0 ? t('edu.st_checked_pts', { n: points }) : t('edu.st_checked')}
      </p>
    )
  }
  if (!canEnter) return null
  if (!show) {
    return (
      <button onClick={() => setShow(true)} className="mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
        <KeyRound size={14} /> {t('edu.st_enter')}
      </button>
    )
  }
  return (
    <form
      className="mt-1 flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (code.trim()) router.push(`/events/checkin?e=${eventId}&c=${encodeURIComponent(code.trim().toUpperCase())}`)
      }}
    >
      <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoFocus placeholder={t('edu.st_code_ph')}
        className="w-36 rounded-md border px-2.5 py-1.5 font-mono text-sm uppercase tracking-widest" style={{ borderColor: 'var(--color-border)' }} />
      <button className="rounded-md px-3 py-1.5 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('edu.st_go')}</button>
    </form>
  )
}
