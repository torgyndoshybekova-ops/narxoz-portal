'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { UserRound, KeyRound, Check } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import StepUpForm from '@/components/StepUpForm'
import { passwordProblem } from '@/lib/password'

export default function AccountSettingsForm({ userId, initialName }: { userId: string; initialName: string }) {
  const { t } = useI18n()
  const supabase = createClient()
  const router = useRouter()

  const [name, setName] = useState(initialName)
  const [nameSaving, setNameSaving] = useState(false)
  const [nameSaved, setNameSaved] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  async function saveName(e: React.FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (n.length < 2 || n.length > 100) {
      setNameError(t('regapi.name'))
      return
    }
    setNameSaving(true)
    setNameError(null)
    setNameSaved(false)

    const { error } = await supabase.from('profiles').update({ full_name: n }).eq('id', userId)

    setNameSaving(false)
    if (error) {
      setNameError(t('profile.err_save') + dbMsg(error.message, t))
      return
    }
    setNameSaved(true)
    router.refresh()
    setTimeout(() => setNameSaved(false), 2000)
  }

  // проверка полей — до запроса кода 2FA
  function checkPassword() {
    setPasswordError(null)
    setPasswordSaved(false)

    if (!currentPassword) {
      setPasswordError(t('profile.err_pw_current'))
      return false
    }
    const pw = passwordProblem(newPassword)
    if (pw) {
      setPasswordError(pw === 'short' ? t('profile.err_pw_short') : t('pw.weak'))
      return false
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('profile.err_pw_mismatch'))
      return false
    }

    if (newPassword === currentPassword) {
      setPasswordError(t('profile.err_pw_same'))
      return false
    }
    return true
  }

  // у кого включена 2FA, сначала вводит свежий код (StepUpForm), сервер это тоже проверяет
  async function savePassword() {
    if (!checkPassword()) return
    setPasswordSaving(true)
    // текущий пароль проверяет сервер — с тем же лимитом попыток, что и при входе
    const res = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: currentPassword, next: newPassword }) }).catch(() => null)
    const data = (await res?.json().catch(() => ({}))) as { error?: string; message?: string } | undefined
    setPasswordSaving(false)
    if (!res || !res.ok) {
      if (data?.error === 'step_up') setPasswordError(t('su.need'))
      else if (data?.error === 'mfa_setup') setPasswordError(t('pw.mfa_setup'))
      else if (data?.error === 'weak') setPasswordError(t('pw.weak'))
      else if (res?.status === 401) setPasswordError(t('profile.err_pw_current_wrong'))
      else if (res?.status === 423) setPasswordError(t('lg.locked_pw'))
      else if (res?.status === 503 || res?.status === 429) setPasswordError(t('lg.busy'))
      else setPasswordError(t('profile.err_pw_change') + (data?.message ? dbMsg(data.message, t) : ''))
      return
    }

    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordSaved(true)
    setTimeout(() => setPasswordSaved(false), 2000)
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <form
        onSubmit={saveName}
        className="rounded-md border p-5 space-y-3"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
            <UserRound size={18} />
          </div>
          <h2 className="font-medium text-sm">{t('profile.name')}</h2>
        </div>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} style={inputStyle} required />
        {nameError && <p className="text-xs text-red-600">{nameError}</p>}
        <button className={`${buttonClass} flex items-center gap-1.5`} style={buttonStyle} disabled={nameSaving}>
          {nameSaved ? <Check size={14} /> : null}
          {nameSaving ? t('profile.saving') : nameSaved ? t('profile.saved') : t('profile.name_save')}
        </button>
      </form>

      <StepUpForm
        action={savePassword}
        validate={checkPassword}
        skipWithoutFactor
        className="rounded-md border p-5 space-y-3"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
            <KeyRound size={18} />
          </div>
          <h2 className="font-medium text-sm">{t('profile.password')}</h2>
        </div>
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder={t('profile.password_current')}
          autoComplete="current-password"
          className={inputClass}
          style={inputStyle}
        />
        <input
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder={t('profile.password_new')}
          className={inputClass}
          style={inputStyle}
        />
        <input
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder={t('profile.password_repeat')}
          className={inputClass}
          style={inputStyle}
        />
        {passwordError && <p className="text-xs text-red-600">{passwordError}</p>}
        <button className={`${buttonClass} flex items-center gap-1.5`} style={buttonStyle} disabled={passwordSaving}>
          {passwordSaved ? <Check size={14} /> : null}
          {passwordSaving ? t('profile.saving') : passwordSaved ? t('profile.saved') : t('profile.password_change')}
        </button>
      </StepUpForm>
    </div>
  )
}
