'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { UserRound, KeyRound, Check } from 'lucide-react'

export default function AccountSettingsForm({ userId, initialName }: { userId: string; initialName: string }) {
  const supabase = createClient()
  const router = useRouter()

  const [name, setName] = useState(initialName)
  const [nameSaving, setNameSaving] = useState(false)
  const [nameSaved, setNameSaved] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  async function saveName(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setNameSaving(true)
    setNameError(null)
    setNameSaved(false)

    const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', userId)

    setNameSaving(false)
    if (error) {
      setNameError('Не удалось сохранить: ' + error.message)
      return
    }
    setNameSaved(true)
    router.refresh()
    setTimeout(() => setNameSaved(false), 2000)
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault()
    setPasswordError(null)
    setPasswordSaved(false)

    if (newPassword.length < 6) {
      setPasswordError('Пароль должен быть не короче 6 символов')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Пароли не совпадают')
      return
    }

    setPasswordSaving(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setPasswordSaving(false)

    if (error) {
      setPasswordError('Не удалось сменить пароль: ' + error.message)
      return
    }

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
          <h2 className="font-medium text-sm">Имя</h2>
        </div>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} style={inputStyle} required />
        {nameError && <p className="text-xs text-red-600">{nameError}</p>}
        <button className={`${buttonClass} flex items-center gap-1.5`} style={buttonStyle} disabled={nameSaving}>
          {nameSaved ? <Check size={14} /> : null}
          {nameSaving ? 'Сохранение...' : nameSaved ? 'Сохранено' : 'Сохранить имя'}
        </button>
      </form>

      <form
        onSubmit={savePassword}
        className="rounded-md border p-5 space-y-3"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
            <KeyRound size={18} />
          </div>
          <h2 className="font-medium text-sm">Пароль</h2>
        </div>
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Новый пароль"
          className={inputClass}
          style={inputStyle}
        />
        <input
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Повторите пароль"
          className={inputClass}
          style={inputStyle}
        />
        {passwordError && <p className="text-xs text-red-600">{passwordError}</p>}
        <button className={`${buttonClass} flex items-center gap-1.5`} style={buttonStyle} disabled={passwordSaving}>
          {passwordSaved ? <Check size={14} /> : null}
          {passwordSaving ? 'Сохранение...' : passwordSaved ? 'Сохранено' : 'Сменить пароль'}
        </button>
      </form>
    </div>
  )
}
