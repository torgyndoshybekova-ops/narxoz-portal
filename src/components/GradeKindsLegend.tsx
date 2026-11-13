'use client'

// Легенда типов оценок: буква на оценке → что это. Свёрнута по умолчанию.
import { Info } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { GRADE_KINDS, kindName, kindShort } from '@/lib/gradeKinds'
import { KindTag } from '@/components/GradeBadge'

export default function GradeKindsLegend({ rules = false }: { rules?: boolean }) {
  const { t } = useI18n()
  return (
    <details className="rounded-md border px-4 py-3 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
        <Info size={15} style={{ color: 'var(--color-primary)' }} /> {t('gk.legend')}
      </summary>
      <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {GRADE_KINDS.map((k) => (
          <li key={k} className="flex items-center gap-2.5">
            <span className="flex w-8 justify-center">{k === 'current' ? <span className="text-xs text-gray-400">—</span> : <KindTag label={t(kindShort(k))} inline />}</span>
            {t(kindName(k))}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-gray-500">{t('gk.colors')}</p>
      {rules && <p className="mt-1 text-xs text-gray-500">{t('gk.rules')}</p>}
    </details>
  )
}
