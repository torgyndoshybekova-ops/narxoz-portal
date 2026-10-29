import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl font-semibold" style={{ color: 'var(--color-primary)' }}>
        404
      </p>
      <h1 className="text-xl font-semibold">Страница не найдена</h1>
      <p className="max-w-md text-sm opacity-70">
        Такой страницы нет или она была перемещена.
      </p>
      <Link
        href="/dashboard"
        className="rounded-xl px-5 py-2.5 text-sm font-medium text-white"
        style={{ background: 'var(--color-primary)' }}
      >
        На главную
      </Link>
    </main>
  )
}
