'use client'

import { useRef, useState } from 'react'
import { Bot, Loader2 } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { aiFail } from '@/lib/aiErrors'

type Review = { grade: number; feedback: string; strengths: string[]; issues: string[]; suspicious?: boolean }

// Кнопка внутри формы оценивания: ИИ предлагает оценку и комментарий, преподаватель решает сам.
export default function AiReviewButton({ submissionId, hasText }: { submissionId: string; hasText: boolean }) {
  const { t } = useI18n()
  const anchor = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [r, setR] = useState<Review | null>(null)
  const [err, setErr] = useState<string | null>(null)

  if (!hasText) return <p className="text-[11px] text-gray-400">{t('ai.review_no_text')}</p>

  async function run() {
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch('/api/ai/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submission_id: submissionId }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : aiFail(j.reason, t) + (j.detail ? ` [${j.detail}]` : ''))
      setR(j)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function apply() {
    const form = anchor.current?.closest('form')
    if (!form || !r) return
    const g = form.elements.namedItem('grade') as HTMLInputElement | null
    const f = form.elements.namedItem('feedback') as HTMLInputElement | null
    if (g) g.value = String(r.grade)
    if (f) f.value = r.feedback
  }

  return (
    <div ref={anchor} className="space-y-2">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-60"
        style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 35%, transparent)', color: 'var(--color-primary)', background: 'var(--tint-red)' }}
      >
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />}
        {busy ? t('ai.review_busy') : r ? t('ai.review_again') : t('ai.review')}
      </button>
      {err && <p className="ai-bad text-xs" style={{ color: 'var(--ai-c)' }}>{err}</p>}
      {r && (
        <div className="rounded-xl border p-3 text-xs" style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 25%, transparent)', background: 'var(--tint-red)' }}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: 'var(--color-primary)' }}>{t('ai.review_suggest', { grade: r.grade })}</span>
            {!r.suspicious && (
              <button type="button" onClick={apply} className="rounded-full px-2.5 py-1 font-medium text-white" style={{ background: 'var(--color-primary)' }}>
                {t('ai.review_apply')}
              </button>
            )}
          </div>
          {r.suspicious && (
            <p className="mb-1.5 rounded-lg px-2 py-1.5 font-medium" style={{ background: 'var(--tint-amber)', color: '#B45309' }}>
              ⚠ {t('ai.review_suspicious')}
            </p>
          )}
          <p className="mb-1.5">{r.feedback}</p>
          {r.strengths.length > 0 && (
            <p className="ai-ok" style={{ color: 'var(--ai-c)' }}>+ {r.strengths.join('; ')}</p>
          )}
          {r.issues.length > 0 && <p className="ai-warn" style={{ color: 'var(--ai-c)' }}>− {r.issues.join('; ')}</p>}
          <p className="mt-1.5 text-[11px] text-gray-400">{t('ai.review_note')}</p>
        </div>
      )}
    </div>
  )
}
