'use client'

import { useOnline } from '@/lib/presence'
import { useI18n } from '@/lib/i18n/client'

export default function OnlineDot({ userId, size }: { userId: string; size: number }) {
  const on = useOnline(userId)
  const { t } = useI18n()
  if (!on) return null
  const d = Math.max(9, Math.round(size * 0.26))
  return (
    <span
      title={t('prof.online')}
      aria-label={t('prof.online')}
      className="absolute rounded-full"
      style={{
        width: d,
        height: d,
        right: 0,
        bottom: 0,
        background: '#22c55e',
        boxShadow: '0 0 0 2px var(--color-surface, #fff)',
      }}
    />
  )
}
