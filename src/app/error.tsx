'use client'

import { useI18n } from '@/lib/i18n/client'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useI18n()
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">{t('err.title')}</h1>
      <p className="max-w-md text-sm opacity-70">
        {t('err.text')}
      </p>
      <div className="flex gap-3">
        <button
          onClick={() => reset()}
          className="rounded-xl px-5 py-2.5 text-sm font-medium text-white"
          style={{ background: 'var(--color-primary)' }}
        >
          {t('err.retry')}
        </button>
        <a href="/dashboard" className="rounded-xl border px-5 py-2.5 text-sm font-medium">
          {t('err.home')}
        </a>
      </div>
    </main>
  )
}
