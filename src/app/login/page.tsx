'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import LogoButton from '@/components/LogoButton'
import RoleShowcase from '@/components/RoleShowcase'
import AuthLoader from '@/components/AuthLoader'
import { Eye, EyeOff } from 'lucide-react'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { useI18n } from '@/lib/i18n/client'

export default function LoginPage() {
  const router = useRouter()
  const { t } = useI18n()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [registered, setRegistered] = useState(false)
  const [showIntro, setShowIntro] = useState(true)
  const [introExiting, setIntroExiting] = useState(false)

  // уже вошёл — сразу в портал; после регистрации показываем подсказку
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) router.replace('/dashboard')
    })
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (new URLSearchParams(window.location.search).get('registered') === '1') setRegistered(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const startExit = setTimeout(() => setIntroExiting(true), 950)
    const unmount = setTimeout(() => setShowIntro(false), 1400)
    return () => {
      clearTimeout(startExit)
      clearTimeout(unmount)
    }
  }, [])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setLoading(false)
      setError(t('auth.login.error'))
      return
    }

    router.push('/dashboard')
    router.refresh()
  }

  return (
    <>
      {showIntro && <AuthLoader exiting={introExiting} />}
      {loading && <AuthLoader />}

      <div className="min-h-screen flex">
        {/* Левая панель */}
        <div
          className="relative hidden lg:flex w-1/2 flex-col justify-between overflow-hidden p-12"
          style={{ background: 'var(--color-primary)' }}
        >
          <div className="self-start">
            <LogoButton dark guide />
          </div>
          <RoleShowcase />
          <p className="text-white/60 text-sm">{t('app.footer')}</p>
        </div>

        {/* Форма */}
        <div className="relative flex-1 min-w-0 flex items-center justify-center p-8">
          <div className="absolute right-4 top-4 z-10"><LanguageSwitcher /></div>
          <form onSubmit={handleLogin} className="w-full max-w-sm space-y-5">
            <div className="lg:hidden mb-8">
              <LogoButton guide />
            </div>

            <RoleShowcase variant="compact" />

            <div>
              <h2 className="font-display text-2xl font-bold">{t('auth.login.title')}</h2>
              <p className="text-sm text-gray-500 mt-1">{t('auth.login.subtitle')}</p>
            </div>

            {registered && !error && (
              <p className="ai-ok ai-tone rounded-md border px-3 py-2 text-sm">{t('auth.login.registered')}</p>
            )}

            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('auth.email')}</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('auth.password')}</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border rounded-md pl-3 pr-10 py-2.5 focus:outline-none focus:ring-2"
                  style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[var(--color-primary)] focus:outline-none transition-colors"
                  tabIndex={-1}
                  aria-label={showPassword ? t('auth.hide_password') : t('auth.show_password')}
                >
                  <span key={showPassword ? 'off' : 'on'} className="password-eye-pop inline-flex">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {loading ? t('auth.login.loading') : t('auth.login.submit')}
            </button>

            <p className="text-sm text-center text-gray-500">
              {t('auth.no_account')}{' '}
              <a href="/register" className="font-medium" style={{ color: 'var(--color-primary)' }}>
                {t('auth.register_by_code')}
              </a>
            </p>

            <p className="text-sm text-center text-gray-500 mt-3">
              <a href="/forgot-password" className="font-medium hover:underline" style={{ color: 'var(--color-primary)' }}>
                {t('auth.forgot')}
              </a>
            </p>
          </form>
        </div>
      </div>
    </>
  )
}
