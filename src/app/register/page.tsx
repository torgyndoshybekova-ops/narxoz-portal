'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import LogoButton from '@/components/LogoButton'
import AuthHelp from '@/components/AuthHelp'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { useI18n } from '@/lib/i18n/client'
import PasswordHelper from '@/components/PasswordHelper'
import { useHumanProof, Honeypot } from '@/lib/humanClient'

export default function RegisterPage() {
  const router = useRouter()
  const { t } = useI18n()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [savedOk, setSavedOk] = useState(true)
  // невидимая проверка «не бот»
  const human = useHumanProof()

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password, inviteCode, human: await human.take() }),
    })

    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      setError(data.error || t('auth.reg.error'))
      return
    }

    router.push('/login?registered=1')
  }

  const fieldClass =
    'w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2'
  const fieldStyle = {
    borderColor: 'var(--color-border)',
    ['--tw-ring-color' as string]: 'var(--color-primary)',
  }

  return (
    <div className="min-h-screen flex">
      <div
        className="hidden lg:flex w-1/2 flex-col justify-between p-12"
        style={{ background: 'var(--color-primary)' }}
      >
        <div className="self-start">
          <LogoButton dark guide />
        </div>
        <div className="text-white space-y-3 max-w-md">
          <h1 className="font-display text-4xl font-bold leading-tight">
            {t('auth.reg.welcome')}
          </h1>
          {/* подзаголовок «только по коду» не повторяем — это первый шаг ниже */}
          <AuthHelp steps topics={[1, 2, 6, 7]} className="pt-3" />
        </div>
        <p className="text-white/60 text-sm">{t('app.footer')}</p>
      </div>

      <div className="relative flex-1 min-w-0 flex items-center justify-center p-8">
        <div className="absolute right-4 top-4 z-10"><LanguageSwitcher /></div>
        <form onSubmit={handleRegister} className="relative w-full max-w-sm space-y-4">
          <Honeypot inputRef={human.hpRef} />
          <div className="lg:hidden mb-8">
            <LogoButton guide />
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold">{t('auth.reg.title')}</h2>
            <p className="text-sm text-gray-500 mt-1">{t('auth.reg.subtitle')}</p>
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('auth.full_name')}</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('auth.email')}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('auth.password')}</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
            <PasswordHelper password={password} onGenerate={setPassword} onSavedChange={setSavedOk} />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('auth.invite_code')}</label>
            <input
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
          </div>

          <button
            type="submit"
            disabled={loading || !savedOk}
            className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
            style={{ background: 'var(--color-primary)' }}
          >
            {loading ? t('auth.reg.loading') : t('auth.reg.submit')}
          </button>

          <p className="text-sm text-center text-gray-500">
            {t('auth.have_account')}{' '}
            <a href="/login" className="font-medium" style={{ color: 'var(--color-primary)' }}>
              {t('auth.sign_in')}
            </a>
          </p>
          {/* на телефоне красной панели нет — подсказки под формой */}
          <AuthHelp tone="light" steps topics={[1, 2, 6, 7]} contacts className="pt-4 lg:hidden" />
        </form>
      </div>
    </div>
  )
}
