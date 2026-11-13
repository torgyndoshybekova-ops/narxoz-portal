'use client'

// Форма важного действия с повторным подтверждением кодом из приложения-аутентификатора.
// Если код вводили меньше 4 минут назад — форма отправляется сразу, иначе сначала спрашиваем код.
// Настоящая проверка — в базе (require_recent_mfa, миграция 20261111000001_step_up): это окно только удобство.
import { useRef, useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notifyError } from '@/lib/notify'
import { Modal } from '@/components/chat/ChatExtras'

export default function StepUpForm({ action, skipIf, skipWithoutFactor, validate, className, style, children }: {
  action: (fd: FormData) => void | Promise<void>
  // не спрашивать код, если поле формы имеет одно из этих значений (например, роль «студент»)
  skipIf?: { field: string; values: string[] }
  // у пользователя нет 2FA (например, студент) — отправлять без кода (сервер проверит сам)
  skipWithoutFactor?: boolean
  // проверка полей до запроса кода: false — форму не отправляем
  validate?: () => boolean
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  const { t } = useI18n()
  const formRef = useRef<HTMLFormElement>(null)
  const pass = useRef(false)
  const submitter = useRef<HTMLButtonElement | null>(null)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  function go() {
    pass.current = true
    formRef.current?.requestSubmit(submitter.current ?? undefined)
  }

  async function check() {
    const sb = createClient()
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    // в списке бывают и строки (старый формат) — берём только записи с меткой времени
    const totp = (data?.currentAuthenticationMethods ?? []).find((m): m is { method: 'totp'; timestamp: number } => typeof m === 'object' && m.method === 'totp')
    if (totp && Date.now() / 1000 - totp.timestamp < 240) return go()
    const { data: f } = await sb.auth.mfa.listFactors()
    const verified = (f?.totp ?? []).find((x) => x.status === 'verified')
    if (!verified) return skipWithoutFactor ? go() : notifyError(t('su.no_factor'))
    setCode('')
    setErr(null)
    setFactorId(verified.id)
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (pass.current) {
      pass.current = false
      return // подтверждено — пусть форма уходит на сервер
    }
    if (validate && !validate()) {
      e.preventDefault()
      return
    }
    if (skipIf) {
      const v = String(new FormData(e.currentTarget).get(skipIf.field) ?? '')
      if (skipIf.values.includes(v)) return
    }
    e.preventDefault()
    const s = (e.nativeEvent as SubmitEvent).submitter
    submitter.current = s instanceof HTMLButtonElement ? s : null
    void check()
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId || code.length !== 6) return
    setBusy(true)
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId, code })
    setBusy(false)
    if (error) {
      setCode('')
      return setErr(/invalid|code/i.test(error.message) ? t('su.wrong') : error.message)
    }
    // новая сессия со свежей отметкой кода уже в cookie — отправляем исходную форму
    setFactorId(null)
    go()
  }

  return (
    <>
      <form ref={formRef} action={action} onSubmit={onSubmit} className={className} style={style}>
        {children}
      </form>
      {factorId && (
        <Modal title={t('su.title')} onClose={() => setFactorId(null)}>
          <form onSubmit={verify} className="space-y-3 p-4">
            <p className="flex items-start gap-2 text-sm opacity-80">
              <ShieldCheck size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--color-primary)' }} />
              {t('su.hint')}
            </p>
            <input
              value={code}
              onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(null) }}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="000000"
              aria-label={t('mfa.code')}
              className="w-full rounded-lg border px-3 py-3 text-center font-mono text-2xl tracking-[0.5em]"
              style={{ borderColor: err ? '#B91C2C' : 'var(--color-border)', background: 'var(--color-bg)' }}
            />
            {err && <p className="text-sm" style={{ color: '#B91C2C' }}>{err}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg font-medium text-white disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {busy && <Loader2 size={16} className="animate-spin" />} {t('su.confirm')}
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
