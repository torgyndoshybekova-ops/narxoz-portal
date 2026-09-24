'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'
import RoleShowcase from '@/components/RoleShowcase'
import AuthLoader from '@/components/AuthLoader'

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [showIntro, setShowIntro] = useState(true)
  const [introExiting, setIntroExiting] = useState(false)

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
      setError('Неверный email или пароль')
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
          className="hidden lg:flex w-1/2 flex-col justify-between p-12"
          style={{ background: 'var(--color-primary)' }}
        >
          <div className="self-start">
            <Logo dark />
          </div>
          <RoleShowcase />
          <p className="text-white/60 text-sm">Narxoz College · Внутренний портал</p>
        </div>

        {/* Форма */}
        <div className="flex-1 min-w-0 flex items-center justify-center p-8">
          <form onSubmit={handleLogin} className="w-full max-w-sm space-y-5">
            <div className="lg:hidden mb-8">
              <Logo />
            </div>

            <RoleShowcase variant="compact" />

            <div>
              <h2 className="font-display text-2xl font-bold">Вход</h2>
              <p className="text-sm text-gray-500 mt-1">Введите данные вашего аккаунта</p>
            </div>

            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <div className="space-y-1">
              <label className="block text-sm font-medium">Email</label>
              <div className="relative">
          <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pr-10 w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-medium">Пароль</label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 focus:outline-none"
            tabIndex={-1}
          >
            {showPassword ? (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858-5.908a10.007 10.007 0 012.122-.063c4.478 0 8.268 2.943 9.542 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21M3 3l18 18" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            )}
          </button>
        </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {loading ? 'Входим...' : 'Войти'}
            </button>

            <p className="text-sm text-center text-gray-500">
              Нет аккаунта?{' '}
              <a href="/register" className="font-medium" style={{ color: 'var(--color-primary)' }}>
                Зарегистрироваться по коду
              </a>
            </p>

        <p className="text-sm text-center text-gray-500 mt-3">
          <a href="/forgot-password" className="font-medium hover:underline" style={{ color: "var(--color-primary)" }}>
            Забыли пароль?
          </a>
        </p>
          </form>
        </div>
      </div>
    </>
  )
}
