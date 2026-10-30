'use client'

import { Printer } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

export default function PrintButton() {
  const { t } = useI18n()
  return (
    <button
      onClick={() => window.print()}
      className="no-print flex items-center gap-2 text-sm font-medium rounded-md border px-3 py-2 transition-colors hover:bg-black/[0.03]"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <Printer size={16} />
      {t('log.21')}
    </button>
  )
}
