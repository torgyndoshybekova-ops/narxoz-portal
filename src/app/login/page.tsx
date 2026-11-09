'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import LogoButton from '@/components/LogoButton'
import RoleShowcase from '@/components/RoleShowcase'
import AuthLoader from '@/components/AuthLoader'
import LockLoader, { type LockState } from '@/components/LockLoader'
import { Eye, EyeOff } from 'lucide-react'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { useI18n } from '@/lib/i18n/client'
import { ForgotHint, LockScreen } from '@/components/LoginGuard'
import { useHumanProof, Honeypot } from '@/lib/humanClient'
import { playSplash, greetNow, markSplashSeen } from '@/components/SplashIntro'

export default function LoginPage() {
  const router = useRouter()
  const { t } = useI18n()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [locks, setLocks] = useState<{ s: LockState[]; c: string } | null>(null)
  const [fails, setFails] = useState(0)
  const [lockedUntil, setLockedUntil] = useState<string | null>(null)
  const [shake, setShake] = useState(0)

  const [registered, setRegistered] = useState(false)
  // невидимая проверка «не бот» (задачка решается в фоне, пока вводят пароль)
  const human = useHumanProof()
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
    setLocks({ s: ['busy'], c: t('lk.checking') })

    // вход идёт через сервер: он считает неверные пароли и закрывает вход после 10 подряд
    let res: Response
    try {
      res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, human: await human.take() }) })
    } catch {
      setLoading(false)
      setLocks(null)
      setError(t('lg.network'))
      return
    }
    const data = (await res.json().catch(() => ({}))) as { fails?: number; until?: string; error?: string }
    if (res.status === 423 && data.until) {
      setLoading(false)
      setLocks(null)
      setFails(data.fails ?? 10)
      setLockedUntil(data.until)
      setPassword('')
      return
    }
    if (!res.ok) {
      setLoading(false)
      setLocks(null)
      if (res.status === 429) setError(t('lg.ip'))
      else if (data.error === 'bot') setError(t('lg.bot'))
      else if (res.status === 503) setError(t('lg.busy'))
      else setError(t('auth.login.error'))
      if (typeof data.fails === 'number') setFails(data.fails)
      setShake((n) => n + 1)
      return
    }

    // пароль верный: нужен ли второй ключ (код из приложения)?
    const quick = document.documentElement.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let two = false
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      two = aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2'
      if (!two) {
        const { data: req } = await supabase.rpc('mfa_my_required')
        two = req === true
      }
    } catch {}
    if (two) {
      setLocks({ s: ['open', 'closed'], c: t('lk.need2') })
      setTimeout(() => window.location.assign('/mfa?next=%2Fdashboard'), quick ? 200 : 1700)
      return
    }
    setLocks({ s: ['open'], c: t('lk.welcome') })
    setTimeout(() => {
      // короткая заставка NC «открывает» портал, пока грузится главная
      markSplashSeen()
      playSplash({ kind: 'short', greet: greetNow() })
      router.push('/dashboard')
      router.refresh()
    }, quick ? 150 : 950)
  }

  return (
    <>
      {showIntro && <AuthLoader exiting={introExiting} />}
      {locks && <LockLoader locks={locks.s} caption={locks.c} />}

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
          <form onSubmit={handleLogin} className="relative w-full max-w-sm space-y-5">
            <Honeypot inputRef={human.hpRef} />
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
              <p key={shake} className={`text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 ${shake ? 'lg-shake' : ''}`}>
                {error}
              </p>
            )}

            {fails >= 5 && !lockedUntil && <ForgotHint fails={fails} max={10} email={email} />}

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
      {lockedUntil && <LockScreen until={lockedUntil} email={email} onClose={() => setLockedUntil(null)} />}
    </>
  )
}
