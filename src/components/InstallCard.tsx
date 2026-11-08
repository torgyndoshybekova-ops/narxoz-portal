'use client'

import { useEffect, useRef, useState } from 'react'
import { Smartphone, Share, PlusSquare, Check, Download } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Установка портала как приложения (PWA). Android и компьютер (Chrome, Edge): своя кнопка «Установить».
// iPhone/iPad (Safari) кнопки установки не даёт — показываем, где «На экран Домой».
type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
type Mode = 'loading' | 'installed' | 'prompt' | 'ios' | 'other'

export default function InstallCard() {
  const { t } = useI18n()
  const [mode, setMode] = useState<Mode>('loading')
  const evt = useRef<Prompt | null>(null)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const early = (window as Window & { __pwa?: Prompt }).__pwa // событие могло прийти до открытия профиля
    if (early && !standalone) evt.current = early
    // eslint-disable-next-line react-hooks/set-state-in-effect -- режим известен только в браузере
    setMode(standalone ? 'installed' : early ? 'prompt' : ios ? 'ios' : 'other')
    const onPrompt = (e: Event) => {
      e.preventDefault()
      evt.current = e as Prompt
      setMode('prompt')
    }
    const onInstalled = () => setMode('installed')
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  async function install() {
    const e = evt.current
    if (!e) return
    await e.prompt()
    const { outcome } = await e.userChoice
    evt.current = null
    if (outcome === 'accepted') setMode('installed')
  }

  if (mode === 'loading') return null
  const done = mode === 'installed'
  return (
    <section className="rounded-md border p-5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-[10px]" />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-medium"><Smartphone size={14} /> {t('pwa.title')}</h2>
            <p className="text-xs text-gray-500">{done ? t('pwa.installed') : t('pwa.hint')}</p>
          </div>
        </div>
        {done && <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: 'var(--tint-green)', color: '#15803D' }}><Check size={13} /> {t('pwa.done')}</span>}
        {mode === 'prompt' && (
          <button type="button" onClick={install} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
            <Download size={15} /> {t('pwa.install')}
          </button>
        )}
      </div>
      {mode === 'ios' && (
        <ol className="mt-3 space-y-1.5 text-sm">
          <li className="flex items-center gap-2"><span className="pwa-step">1</span> {t('pwa.ios1')} <Share size={15} style={{ color: '#007AFF' }} /></li>
          <li className="flex items-center gap-2"><span className="pwa-step">2</span> {t('pwa.ios2')} <PlusSquare size={15} /></li>
          <li className="flex items-center gap-2"><span className="pwa-step">3</span> {t('pwa.ios3')}</li>
        </ol>
      )}
      {mode === 'other' && <p className="mt-3 text-xs text-gray-500">{t('pwa.other')}</p>}
    </section>
  )
}
