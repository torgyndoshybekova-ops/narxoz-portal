'use client'

import { useEffect, useState } from 'react'
import Logo from '@/components/Logo'
import { useI18n } from '@/lib/i18n/client'
import { useHumanProof, Honeypot } from '@/lib/humanClient'

export default function ForgotPasswordPage() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // невидимая проверка «не бот»
  const human = useHumanProof()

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

    // письмо отправляет сервер (там же лимит: не больше 3 писем на одну почту в час)
    const res = await fetch('/api/auth/reset-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, human: await human.take() }) }).catch(() => null)
    const j = res ? await res.json().catch(() => ({})) : {}
    setLoading(false)
    if (!res || !res.ok) {
      if (!res || res.status === 503) setError(t('lg.busy'))
      else if (j.error === 'rate') setError(t('forgot.err_rate'))
      else if (j.error === 'bot') setError(t('lg.bot'))
      else if (j.error === 'unauth') setError(t('forgot.err_unauth'))
      else setError(t('lg.busy'))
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
          <form onSubmit={handleSubmit} className="relative space-y-4">
            <Honeypot inputRef={human.hpRef} />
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
