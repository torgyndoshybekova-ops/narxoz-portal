'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Logo from '@/components/Logo'

export default function RegisterPage() {
  const router = useRouter()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password, inviteCode }),
    })

    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      setError(data.error || 'Ошибка регистрации')
      return
    }

    router.push('/login')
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
          <Logo dark />
        </div>
        <div className="text-white space-y-3 max-w-sm">
          <h1 className="font-display text-4xl font-bold leading-tight">
            Добро пожаловать в колледж
          </h1>
          <p className="text-white/80">
            Регистрация только по коду приглашения — доступ есть у преподавателей
            и студентов колледжа.
          </p>
        </div>
        <p className="text-white/60 text-sm">Narxoz College · Внутренний портал</p>
      </div>

      <div className="flex-1 min-w-0 flex items-center justify-center p-8">
        <form onSubmit={handleRegister} className="w-full max-w-sm space-y-4">
          <div className="lg:hidden mb-8">
            <Logo />
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold">Регистрация</h2>
            <p className="text-sm text-gray-500 mt-1">По коду приглашения от администратора</p>
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="space-y-1">
            <label className="block text-sm font-medium">Полное имя</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium">Email</label>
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
            <label className="block text-sm font-medium">Пароль</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={fieldClass}
              style={fieldStyle}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium">Код приглашения</label>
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
            disabled={loading}
            className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
            style={{ background: 'var(--color-primary)' }}
          >
            {loading ? 'Регистрируем...' : 'Зарегистрироваться'}
          </button>

          <p className="text-sm text-center text-gray-500">
            Уже есть аккаунт?{' '}
            <a href="/login" className="font-medium" style={{ color: 'var(--color-primary)' }}>
              Войти
            </a>
          </p>
        </form>
      </div>
    </div>
  )
}
