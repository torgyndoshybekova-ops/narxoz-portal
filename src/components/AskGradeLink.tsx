'use client'

import Link from 'next/link'
import { MessageSquareWarning } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Кнопка «Вопрос по оценке» у конкретной оценки или проверенного ДЗ — ведёт в форму обращения.
export default function AskGradeLink({ gradeId, submissionId, compact = false }: { gradeId?: string; submissionId?: string; compact?: boolean }) {
  const { t } = useI18n()
  const href = gradeId ? `/grades/appeals?grade=${gradeId}` : `/grades/appeals?sub=${submissionId}`
  return (
    <Link href={href} title={t('ap.ask')} aria-label={t('ap.ask')}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md text-xs font-medium text-gray-500 hover:bg-black/5 hover:text-[var(--color-primary)] print:hidden ${compact ? 'p-1.5' : 'px-2 py-1'}`}>
      <MessageSquareWarning size={14} />
      {!compact && <span>{t('ap.ask')}</span>}
    </Link>
  )
}
