'use client'

import { useI18n } from '@/lib/i18n/client'

export default function DashboardHero({
  name,
  subtitle,
}: {
  name: string
  subtitle: string
}) {
  const { t } = useI18n()
  return (
    <div
      className="relative overflow-hidden rounded-xl p-6 sm:p-8 text-white"
      style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))' }}
    >
      <span
        aria-hidden
        className="absolute -right-3 -top-8 font-display font-bold select-none pointer-events-none"
        style={{ fontSize: '10rem', lineHeight: 1, color: 'rgba(255,255,255,0.08)' }}
      >
        X
      </span>
      <div className="relative">
        <h1 className="font-display text-2xl sm:text-3xl font-bold break-words">
          {t('dash.welcome', { name })}
        </h1>
        <p className="mt-1 text-sm sm:text-base" style={{ color: 'rgba(255,255,255,0.85)' }}>
          {subtitle}
        </p>
      </div>
    </div>
  )
}
