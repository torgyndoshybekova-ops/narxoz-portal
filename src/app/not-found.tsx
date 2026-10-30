import Link from 'next/link'
import { getI18n } from '@/lib/i18n/server'

export default async function NotFound() {
  const { t } = await getI18n()
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl font-semibold" style={{ color: 'var(--color-primary)' }}>
        404
      </p>
      <h1 className="text-xl font-semibold">{t('notfound.title')}</h1>
      <p className="max-w-md text-sm opacity-70">
        {t('notfound.text')}
      </p>
      <Link
        href="/dashboard"
        className="rounded-xl px-5 py-2.5 text-sm font-medium text-white"
        style={{ background: 'var(--color-primary)' }}
      >
        {t('err.home')}
      </Link>
    </main>
  )
}
