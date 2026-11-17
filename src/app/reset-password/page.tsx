'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'
import PasswordHelper from '@/components/PasswordHelper'
import { useI18n } from '@/lib/i18n/client'
import Link from 'next/link'
import { passwordProblem } from '@/lib/password'

// Сессия открыта по ссылке из письма «Сбросить пароль»? Supabase отмечает это в токене (amr: recovery).
// Обычный вход сюда не пускаем: там пароль меняют в профиле с проверкой текущего пароля и свежего кода 2FA.
function isRecoverySession(accessToken: string | undefined): boolean {
  if (!accessToken) return false
  try {
    const part = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '='))) as { amr?: { method?: string; timestamp?: number }[] }
    // ссылка из письма — не старше часа
    return !!claims.amr?.some((a) => a.method === 'recovery' && (!a.timestamp || Date.now() / 1000 - a.timestamp < 3600))
  } catch {
    return false
  }
}

export default function ResetPasswordPage() {
  const { t } = useI18n()
  const router = useRouter()
  const supabase = createClient()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [savedOk, setSavedOk] = useState(true)
  // ссылка из письма не сработала (истекла, уже использована, открыта без токена)
  const [noLink, setNoLink] = useState(false)
  // вошли обычным способом (не по ссылке из письма) — менять пароль нужно в профиле
  const [notRecovery, setNotRecovery] = useState(false)

  useEffect(() => {
    // Слушаем событие восстановления пароля от Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && isRecoverySession(session?.access_token))) {
        setNotRecovery(false)
        setSessionReady(true)
      }
    })

    // Проверяем текущую сессию: подходит только открытая по ссылке из письма
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return
      if (isRecoverySession(session.access_token)) setSessionReady(true)
      else setNotRecovery(true)
    })
    // токен из ссылки разбирается за доли секунды; если за 3 с сессии нет — ссылка недействительна
    const timer = setTimeout(() => setNoLink(true), 3000)

    return () => { subscription.unsubscribe(); clearTimeout(timer) }
  }, [supabase])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const pw = passwordProblem(password)
    if (pw) {
      setError(pw === 'short' ? t('reset.err_short') : t('pw.weak'))
      return
    }
    if (password !== confirm) {
      setError(t('reset.err_mismatch'))
      return
    }

    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (!error) await supabase.auth.signOut({ scope: 'others' }).catch(() => {}) // чужие сессии больше не действуют
    setLoading(false)

    if (error) {
      // у кого включена 2FA, Supabase требует код (уровень aal2) — это не «просроченная ссылка»
      if (/aal|mfa|factor/i.test(`${error.code ?? ''} ${error.message}`)) {
        // включена 2FA: Supabase ждёт код — ведём на ввод кода и возвращаем сюда задать пароль
        setError(t('reset.err_mfa'))
        router.push('/mfa?next=' + encodeURIComponent('/reset-password'))
        return
      }
      setError(t('reset.err_link'))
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
          <h2 className="font-display text-2xl font-bold">{t('reset.title')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('reset.lead')}</p>
        </div>

        {done ? (
          <div className="text-sm rounded-md px-3 py-3" style={{ background: 'var(--tint-green)', color: '#15803D' }}>
            {t('reset.done')}
          </div>
        ) : !sessionReady ? (
          notRecovery ? (
            <div className="space-y-3 text-sm">
              <p className="rounded-md border px-3 py-3" style={{ borderColor: 'var(--color-border)' }}>{t('reset.use_profile')}</p>
              <Link href="/profile#security" className="inline-block font-medium" style={{ color: 'var(--color-primary)' }}>{t('reset.to_profile')}</Link>
            </div>
          ) : noLink ? (
            <div className="space-y-3 text-sm">
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-3 text-red-700">{t('reset.no_link')}</p>
              <Link href="/forgot-password" className="inline-block font-medium" style={{ color: 'var(--color-primary)' }}>{t('reset.request_new')}</Link>
            </div>
          ) : (
            <div className="h-24 animate-pulse rounded-md" style={{ background: 'var(--color-bg)' }} />
          )
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('reset.new')}</label>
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
              <label className="block text-sm font-medium font-sans">{t('reset.repeat')}</label>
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
              {loading ? t('reset.saving') : t('reset.save')}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
