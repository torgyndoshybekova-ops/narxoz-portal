'use client'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Что-то пошло не так</h1>
      <p className="max-w-md text-sm opacity-70">
        Произошла непредвиденная ошибка. Попробуйте обновить страницу. Если ошибка повторяется,
        сообщите администратору.
      </p>
      <div className="flex gap-3">
        <button
          onClick={() => reset()}
          className="rounded-xl px-5 py-2.5 text-sm font-medium text-white"
          style={{ background: 'var(--color-primary)' }}
        >
          Повторить
        </button>
        <a href="/dashboard" className="rounded-xl border px-5 py-2.5 text-sm font-medium">
          На главную
        </a>
      </div>
    </main>
  )
}
