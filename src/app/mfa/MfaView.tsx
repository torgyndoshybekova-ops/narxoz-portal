'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Copy, LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import Logo from '@/components/Logo'
import LockLoader, { MiniLocks, type LockState } from '@/components/LockLoader'
import { safeInternalPath } from '@/lib/safePath'

type State =
  | { kind: 'loading' }
  | { kind: 'verify'; factorId: string }
  | { kind: 'setup'; factorId: string; qr: string; secret: string }
  | { kind: 'error'; text: string }

// куда вернуться после кода: только внутренние адреса портала
// куда вернуться после кода: только внутренний путь (не «/\чужой-сайт») и не снова /mfa
const safeNext = (n: string | null) => {
  const p = safeInternalPath(n)
  return p.startsWith('/mfa') ? '/dashboard' : p
}

// Второй шаг входа: код из приложения-аутентификатора (TOTP). Нет приложения — сначала настройка по QR.
export default function MfaView({ required, next, optional }: { required: boolean; next: string | null; optional: boolean }) {
  const { t } = useI18n()
  const [st, setSt] = useState<State>({ kind: 'loading' })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const started = useRef(false)
  const [locks, setLocks] = useState<{ s: LockState[]; c: string } | null>(null)

  useEffect(() => {
    if (started.current) return // в режиме разработки эффект вызывается дважды — второй раз не создаём фактор
    started.current = true
    const supabase = createClient()
    ;(async () => {
      const { data: f, error } = await supabase.auth.mfa.listFactors()
      if (error) return setSt({ kind: 'error', text: t('mfa.failed', { msg: error.message }) })
      const verified = (f?.totp ?? []).filter((x) => x.status === 'verified')
      if (verified.length) return setSt({ kind: 'verify', factorId: verified[0].id })
      // незаконченные настройки (закрыли страницу на QR) убираем и начинаем заново
      for (const x of f?.all ?? []) if (x.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: x.id })
      const { data, error: e2 } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Narxoz Portal ${new Date().toISOString().slice(0, 16)}`, issuer: 'Narxoz Portal' })
      if (e2 || !data) {
        const m = e2?.message || ''
        return setSt({ kind: 'error', text: /disabled|not enabled|mfa_totp_enroll_not_enabled/i.test(m) ? t('mfa.disabled_server') : t('mfa.failed', { msg: m }) })
      }
      setSt({ kind: 'setup', factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
    })()
  }, [t])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (st.kind !== 'verify' && st.kind !== 'setup') return
    const c = code.replace(/\D/g, '')
    if (c.length !== 6) return setErr(t('mfa.wrong'))
    setBusy(true)
    setErr(null)
    setLocks({ s: ['open', 'busy'], c: t('lk.code_check') })
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: st.factorId, code: c })
    if (error) {
      setLocks(null)
      setBusy(false)
      setCode('')
      return setErr(/invalid|code/i.test(error.message) ? t('mfa.wrong') : t('mfa.failed', { msg: error.message }))
    }
    // второй замок открывается, затем полная перезагрузка: сервер увидит новую сессию (aal2) в cookie
    setLocks({ s: ['open', 'open'], c: t('lk.access') })
    const quick = document.documentElement.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setTimeout(() => {
      try {
        sessionStorage.setItem('nx-splash-next', '1') // после входа — короткая заставка
      } catch {}
      window.location.assign(safeNext(next))
    }, quick ? 150 : 1100)
  }

  const title = st.kind === 'setup' ? t('mfa.title_setup') : t('mfa.title_verify')

  return (
    <>
    {locks && <LockLoader locks={locks.s} caption={locks.c} settledFirst />}
    <div className="relative z-10 flex min-h-dvh items-center justify-center p-5">
      <div className="w-full max-w-sm space-y-5">
        <Logo />
        <div className="space-y-4 rounded-xl border p-5 sm:p-6" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
          <div className="flex items-start gap-3">
            <div className="flex h-10 shrink-0 items-center">
              <MiniLocks second="closed" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold leading-tight">{title}</h1>
              {required && st.kind === 'setup' && <p className="mt-1 text-xs text-gray-500">{t('mfa.required_hint')}</p>}
            </div>
          </div>

          {st.kind === 'loading' && (
            <div className="flex justify-center py-8">
              <Loader2 className="animate-spin text-gray-400" />
            </div>
          )}

          {st.kind === 'error' && <p className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)', color: '#B91C2C' }}>{st.text}</p>}

          {st.kind === 'setup' && (
            <ol className="space-y-3 text-sm">
              <li><b>1.</b> {t('mfa.step1')}</li>
              <li>
                <b>2.</b> {t('mfa.step2')}
                {/* QR-код Supabase отдаёт готовой SVG-картинкой; фон белый, чтобы сканировался и в тёмной теме */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={st.qr} alt="QR" width={184} height={184} className="mx-auto mt-2 rounded-lg bg-white p-2" />
                <span className="mt-2 block text-xs text-gray-500">{t('mfa.manual')}</span>
                <span className="mt-1 flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-md px-2 py-1 text-xs" style={{ background: 'var(--color-bg)' }}>{st.secret}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(st.secret)
                      notify(t('mfa.copied'))
                    }}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    <Copy size={13} /> {t('mfa.copy')}
                  </button>
                </span>
              </li>
              <li><b>3.</b> {t('mfa.step3')}</li>
            </ol>
          )}

          {st.kind === 'verify' && <p className="text-sm text-gray-600">{t('mfa.verify_hint')}</p>}

          {(st.kind === 'verify' || st.kind === 'setup') && (
            <form onSubmit={submit} className="space-y-3">
              <input
                value={code}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setCode(v)
                  setErr(null)
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="000000"
                aria-label={t('mfa.code')}
                className="w-full rounded-lg border px-3 py-3 text-center font-mono text-2xl tracking-[0.5em]"
                style={{ borderColor: err ? '#B91C2C' : 'var(--color-border)', background: 'var(--color-bg)' }}
              />
              {err && <p className="text-sm" style={{ color: '#B91C2C' }}>{err}</p>}
              <button type="submit" disabled={busy || code.length !== 6} className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg font-medium text-white disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
                {busy && <Loader2 size={16} className="animate-spin" />} {t('mfa.confirm')}
              </button>
            </form>
          )}

          <div className="flex items-center justify-between gap-3 border-t pt-3 text-sm" style={{ borderColor: 'var(--color-border)' }}>
            {optional ? (
              <a href={safeNext(next)} className="text-gray-500 hover:underline">{t('mfa.cancel')}</a>
            ) : (
              <form action="/api/auth/signout" method="post" onSubmit={() => { try { sessionStorage.clear() } catch {} }}>
                <button type="submit" className="inline-flex items-center gap-1.5 text-gray-500 hover:underline">
                  <LogOut size={14} /> {t('mfa.signout')}
                </button>
              </form>
            )}
          </div>
          {st.kind === 'verify' && <p className="text-xs text-gray-400">{t('mfa.lost')}</p>}
        </div>
      </div>
    </div>
    </>
  )
}
