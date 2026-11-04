'use client'

import { useEffect, useState } from 'react'
import { ShieldCheck, ShieldOff, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'

// Двухфакторная защита в профиле: статус, включить (страница /mfa), выключить — если не обязательна.
export default function SecurityCard({ required }: { required: boolean }) {
  const { t } = useI18n()
  const [factors, setFactors] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void createClient()
      .auth.mfa.listFactors()
      .then(({ data }) => setFactors((data?.totp ?? []).filter((f) => f.status === 'verified').map((f) => f.id)))
  }, [])

  async function disable() {
    if (!factors?.length || required) return
    setBusy(true)
    const supabase = createClient()
    for (const id of factors) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: id })
      if (error) {
        setBusy(false)
        return notifyError(t('mfa.failed', { msg: error.message }))
      }
    }
    await supabase.auth.refreshSession() // сессия снова обычная (aal1)
    setFactors([])
    setBusy(false)
    notify(t('mfa.disabled_ok'))
  }

  const on = !!factors?.length
  return (
    <section id="security" className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md" style={on ? { background: '#16803D', color: '#fff' } : { background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
          {on ? <ShieldCheck size={18} /> : <ShieldOff size={18} />}
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-medium">{t('mfa.card_title')}</h2>
          <p className="text-xs text-gray-500">
            {factors === null ? '…' : on ? t('mfa.card_on') : t('mfa.card_off')} {required && t('mfa.card_required')}
          </p>
        </div>
      </div>
      {factors !== null && !on && (
        <a href="/mfa?setup=1&next=%2Fprofile%23security" className="inline-flex min-h-[40px] items-center rounded-md px-4 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
          {t('mfa.enable')}
        </a>
      )}
      {on && !required && (
        <button type="button" onClick={disable} disabled={busy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-4 text-sm font-medium disabled:opacity-60" style={{ borderColor: 'var(--color-border)' }}>
          {busy && <Loader2 size={14} className="animate-spin" />} {t('mfa.disable')}
        </button>
      )}
    </section>
  )
}
