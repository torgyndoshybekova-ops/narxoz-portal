'use client'

import { useEffect, useState } from 'react'
import { BellRing, BellOff } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { cardStyle } from '@/components/adminStyles'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'

// Web Push: уведомления портала прямо в браузер/на телефон (даже когда вкладка закрыта).
// Подписка хранится в push_subscriptions (видна только владельцу), отправляет воркер уведомлений.
const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

type State = 'loading' | 'unsupported' | 'denied' | 'off' | 'on'

export default function PushCard() {
  const { t } = useI18n()
  const [state, setState] = useState<State>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const ok = KEY && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
      if (!ok) return alive && setState('unsupported')
      if (Notification.permission === 'denied') return alive && setState('denied')
      const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => undefined)
      const sub = await reg?.pushManager.getSubscription().catch(() => null)
      // браузер подписан — но на меня ли? (на общем компьютере подписка могла остаться от другого)
      let mine = false
      if (sub) {
        const { data } = await createClient().from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle()
        mine = !!data
      }
      if (alive) setState(mine ? 'on' : 'off')
    })()
    return () => { alive = false }
  }, [])

  async function enable() {
    if (busy) return
    setBusy(true)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setState(perm === 'denied' ? 'denied' : 'off'); return }
      const reg = (await navigator.serviceWorker.getRegistration('/sw.js')) ?? (await navigator.serviceWorker.register('/sw.js'))
      await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(KEY) }))
      const j = sub.toJSON()
      const supabase = createClient()
      // подписка этого браузера переходит ко мне (старая запись — моя или прошлого пользователя — удаляется в базе)
      const { error } = await supabase.rpc('push_subscribe', {
        p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh ?? '', p_auth: j.keys?.auth ?? '', p_ua: navigator.userAgent.slice(0, 300),
      })
      if (error) { await sub.unsubscribe().catch(() => {}); notifyError(dbMsg(error.message, t)); return }
      setState('on')
      notify(t('push.on_ok'))
    } catch {
      notifyError(t('push.err'))
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    if (busy) return
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await createClient().from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
        await sub.unsubscribe().catch(() => {})
      }
      setState('off')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border p-5" style={cardStyle}>
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
          {state === 'on' ? <BellRing size={18} /> : <BellOff size={18} />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{t('push.title')}</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {state === 'unsupported' ? t('push.unsupported') : state === 'denied' ? t('push.denied') : state === 'on' ? t('push.on_hint') : t('push.hint')}
          </p>
        </div>
        {(state === 'off' || state === 'on') && (
          <button type="button" disabled={busy} onClick={state === 'on' ? disable : enable}
            className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-60"
            style={state === 'on' ? { border: '1px solid var(--color-border)' } : { background: 'var(--color-primary)', color: '#fff' }}>
            {state === 'on' ? t('push.off') : t('push.on')}
          </button>
        )}
      </div>
    </section>
  )
}
