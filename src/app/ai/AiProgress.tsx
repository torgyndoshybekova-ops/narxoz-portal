'use client'

import { useState } from 'react'
import { Eye, Loader2, X as XIcon, GraduationCap, History, Trophy } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import type { LessonSummary, PublicLesson } from '@/lib/aiLessons'
import type { AiPageData } from './page'
import { StatusChip } from './AiLesson'
import LessonReview from './LessonReview'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

// Родитель: как ребёнок проходит уроки ИИ-учителя (только просмотр).
export default function AiProgress({ data }: { data: AiPageData }) {
  const { t } = useI18n()
  const [viewing, setViewing] = useState<PublicLesson | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function view(s: LessonSummary | null) {
    if (!s) return
    setBusy(s.id)
    try {
      const res = await fetch(`/api/ai/lesson?id=${s.id}`)
      const j = await res.json()
      if (res.ok) setViewing(j.lesson)
    } finally {
      setBusy(null)
    }
  }

  const done = data.history.filter((h) => h.done)
  const avg = done.length ? Math.round((done.reduce((s, h) => s + h.score / h.total, 0) / done.length) * 100) : null

  return (
    <div className="space-y-4 pb-6 pt-4">
      <div className="ai-in grid grid-cols-2 gap-3">
        <div className="rounded-2xl border p-4" style={surface}>
          <p className="text-xs text-gray-500">{t('ai.p_done')}</p>
          <p className="mt-1 text-2xl font-bold">{done.length}</p>
        </div>
        <div className="rounded-2xl border p-4" style={surface}>
          <p className="flex items-center gap-1 text-xs text-gray-500"><Trophy size={12} /> {t('ai.p_avg')}</p>
          <p className="mt-1 text-2xl font-bold">{avg === null ? '—' : `${avg}%`}</p>
        </div>
      </div>
      <p className="px-1 text-sm text-gray-500">{t('ai.p_intro', { name: data.childName || '—' })}</p>

      {data.assignments.length > 0 && (
        <section className="ai-in ai-in-1 space-y-2 rounded-2xl border p-4" style={surface}>
          <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><GraduationCap size={16} style={{ color: 'var(--color-primary)' }} /> {t('ai.as_from_teachers')}</p>
          {data.assignments.map((a) => (
            <Row onView={view} busy={busy} key={a.id} title={a.topic} sub={`${a.subject} · ${a.teacher_name}${a.due_at ? ' · ' + t('ai.as_due', { date: fmtDM(a.due_at) }) : ''}`} s={a.mine} />
          ))}
        </section>
      )}

      <section className="ai-in ai-in-2 space-y-2 rounded-2xl border p-4" style={surface}>
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><History size={16} style={{ color: 'var(--color-primary)' }} /> {t('ai.h_title')}</p>
        {data.history.length === 0 && <p className="text-sm text-gray-500">{t('ai.p_empty')}</p>}
        {data.history.map((h) => <Row onView={view} busy={busy} key={h.id} title={h.topic} sub={[h.subject, fmtDM(h.updated_at)].filter(Boolean).join(' · ')} s={h} />)}
      </section>

      {viewing && (
        <div className="app-modal fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setViewing(null)}>
          <div className="ai-in max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-2xl border p-4" style={surface} onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{viewing.topic}</p>
                <p className="text-xs text-gray-500">{t('ai.l_score', { score: viewing.score, total: viewing.plan.length })}</p>
              </div>
              <button onClick={() => setViewing(null)} className="rounded-lg p-1 hover:bg-black/5"><XIcon size={18} /></button>
            </div>
            <LessonReview lesson={viewing} />
          </div>
        </div>
      )}
    </div>
  )
}

function Row({ title, sub, s, onView, busy }: { title: string; sub: string; s: LessonSummary | null; onView: (s: LessonSummary | null) => void; busy: string | null }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-xs text-gray-500">{sub}</p>
      </div>
      <StatusChip s={s} />
      <button onClick={() => onView(s)} disabled={!s || busy !== null} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border disabled:opacity-30" style={{ borderColor: 'var(--color-border)' }}>
        {busy && busy === s?.id ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
      </button>
    </div>
  )
}
