'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'
import { useI18n } from '@/lib/i18n/client'

export default function ForgotPasswordPage() {
  const { t } = useI18n()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // со страницы входа почта приходит в ссылке — подставляем её
  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get('email')
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (e) setEmail(e)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    // не больше 3 писем на одну почту в час (проверяет сервер)
    const gate = await fetch('/api/auth/reset-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }).catch(() => null)
    if (gate && (gate.status === 429 || gate.status === 503)) {
      setLoading(false)
      setError(gate.status === 503 ? t('lg.busy') : t('forgot.err_rate'))
      return
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })

    setLoading(false)
    if (error) {
      const m = `${error.message} ${error.code ?? ''}`.toLowerCase()
      if (error.status === 429 || m.includes('rate limit') || m.includes('over_email_send_rate_limit')) {
        setError(t('forgot.err_rate'))
      } else if (m.includes('not authorized')) {
        setError(t('forgot.err_unauth'))
      } else {
        setError(t('forgot.err_fail', { msg: error.message }))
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
          <h2 className="font-display text-2xl font-bold">{t('forgot.title')}</h2>
          <p className="text-sm text-gray-500 mt-1">
            {t('forgot.lead')}
          </p>
        </div>

        {sent ? (
          <div className="text-sm rounded-md px-3 py-3" style={{ background: 'var(--tint-green)', color: '#15803D' }}>
            {t('forgot.sent', { email })}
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
              {loading ? t('forgot.sending') : t('forgot.send')}
            </button>
          </form>
        )}

        <p className="text-sm text-center text-gray-500">
          <a href="/login" className="font-medium" style={{ color: 'var(--color-primary)' }}>
            {t('forgot.back')}
          </a>
        </p>
      </div>
    </div>
  )
}
