'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'
import PasswordHelper from '@/components/PasswordHelper'

export default function ResetPasswordPage() {
  const router = useRouter()
  const supabase = createClient()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [savedOk, setSavedOk] = useState(true)

  useEffect(() => {
    // Слушаем событие восстановления пароля от Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setSessionReady(true)
      }
    })

    // Проверяем текущую сессию
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setSessionReady(true)
    })

    return () => subscription.unsubscribe()
  }, [supabase])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('Пароль должен быть не короче 8 символов')
      return
    }
    if (password !== confirm) {
      setError('Пароли не совпадают')
      return
    }

    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)

    if (error) {
      setError('Ссылка недействительна или устарела. Запросите новую.')
      return
    }
    setDone(true)
    setTimeout(() => {
      router.push('/login')
    }, 2000)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-5">
        <div className="mb-8">
          <Logo />
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold">Новый пароль</h2>
          <p className="text-sm text-gray-500 mt-1">Придумайте новый пароль для входа</p>
        </div>

        {done ? (
          <div className="text-sm rounded-md px-3 py-3" style={{ background: 'var(--tint-green)', color: '#15803D' }}>
            Пароль изменён. Переходим ко входу...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <label className="block text-sm font-medium">Новый пароль</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
            </div>
            <PasswordHelper
              password={password}
              onGenerate={(pw) => { setPassword(pw); setConfirm(pw) }}
              onSavedChange={setSavedOk}
            />
            <div className="space-y-1">
              <label className="block text-sm font-medium font-sans">Повторите пароль</label>
              <input
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full border rounded-md px-3 py-2.5 focus:outline-none focus:ring-2"
                style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
              />
            </div>
            <button
              type="submit"
              disabled={loading || !savedOk}
              className="w-full text-white py-2.5 rounded-md font-medium transition-colors disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {loading ? 'Сохраняем...' : 'Сохранить пароль'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
