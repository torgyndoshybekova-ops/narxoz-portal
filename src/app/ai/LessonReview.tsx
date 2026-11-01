'use client'

import { Check, X as XIcon } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { PublicLesson } from '@/lib/aiLessons'

// Разбор пройденного урока: вопросы, выбранный и правильный ответы, пояснения.
export default function LessonReview({ lesson }: { lesson: PublicLesson }) {
  const { t } = useI18n()
  const steps = lesson.steps.filter((s) => s.picked !== null)
  if (!steps.length) return <p className="py-3 text-sm text-gray-500">{t('ai.r_empty')}</p>
  return (
    <div className="space-y-2.5">
      {steps.map((s, i) => {
        const ok = s.picked === s.correct
        return (
          <div key={i} className="ai-in rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--color-border)', animationDelay: `${i * 0.06}s` }}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              {t('ai.l_step', { n: i + 1, total: lesson.plan.length })} · {s.title}
            </p>
            <p className="mb-2 font-medium">{s.question}</p>
            <div className="space-y-1">
              {s.options.map((o, j) => {
                const right = j === s.correct
                const wrong = j === s.picked && !right
                if (!right && !wrong) return null
                return (
                  <div key={j} className={`ai-tone flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${right ? 'ai-ok' : 'ai-bad'}`}>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ai-tone-dot ${right ? 'ai-ok' : 'ai-bad'}`}>
                      {right ? <Check size={12} /> : <XIcon size={12} />}
                    </span>
                    <span>{o}</span>
                    {right && s.picked === j && <span className="ml-auto text-[11px] font-semibold">{t('ai.r_their')}</span>}
                    {wrong && <span className="ml-auto text-[11px] font-semibold">{t('ai.r_their')}</span>}
                  </div>
                )
              })}
            </div>
            {s.why && <p className="mt-2 text-xs text-gray-500">{s.why}</p>}
            {!ok && <span className="sr-only">✗</span>}
          </div>
        )
      })}
    </div>
  )
}
