'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'

export default function ForgotPasswordPage() {
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })

    setLoading(false)
    if (error) {
      const m = `${error.message} ${error.code ?? ''}`.toLowerCase()
      if (error.status === 429 || m.includes('rate limit') || m.includes('over_email_send_rate_limit')) {
        setError('Слишком много запросов. Подождите около часа и попробуйте снова.')
      } else if (m.includes('not authorized')) {
        setError('Почтовый сервис ещё не настроен для этого адреса. Обратитесь к администратору.')
      } else {
        setError(`Не удалось отправить письмо: ${error.message}`)
      }
      return
    }
    setSent(true)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-5">
        <div className="mb-8">
          <Logo />
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold">Восстановление пароля</h2>
          <p className="text-sm text-gray-500 mt-1">
            Введите email — пришлём ссылку для сброса пароля
          </p>
        </div>

        {sent ? (
          <div className="text-sm rounded-md px-3 py-3" style={{ background: 'var(--tint-green)', color: '#15803D' }}>
            Письмо отправлено на {email}. Проверьте почту (и папку «Спам») и перейдите по ссылке.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <label className="block text-sm font-medium">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {loading ? 'Отправляем...' : 'Отправить ссылку'}
            </button>
          </form>
        )}

        <p className="text-sm text-center text-gray-500">
          <a href="/login" className="font-medium" style={{ color: 'var(--color-primary)' }}>
            ← Вернуться ко входу
          </a>
        </p>
      </div>
    </div>
  )
}
