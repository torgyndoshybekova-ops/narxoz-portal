'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, X, AlertTriangle } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Сканер QR и штрихкода (ISBN) камерой телефона. Библиотека грузится только при открытии окна
// и лежит в самом проекте — работает и без интернета. Если камеры нет — ручной ввод кода.
export default function BookScanner({ onCode, onClose, error }: { onCode: (code: string) => void; onClose: () => void; error: string | null }) {
  const { t } = useI18n()
  const [camErr, setCamErr] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const done = useRef(false)
  const cb = useRef(onCode)
  useEffect(() => { cb.current = onCode }, [onCode])

  // закрытие клавишей Esc
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  useEffect(() => {
    let stop: (() => Promise<void>) | null = null
    let alive = true
    ;(async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import('html5-qrcode')
        if (!alive) return
        const qr = new Html5Qrcode('book-scan-view', { verbose: false, formatsToSupport: [F.QR_CODE, F.EAN_13, F.EAN_8, F.CODE_128] })
        await qr.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 160 } }, (text) => {
          if (done.current) return
          done.current = true
          cb.current(text.trim())
          setTimeout(() => { done.current = false }, 1500)
        }, () => {})
        stop = async () => { try { await qr.stop(); qr.clear() } catch {} }
        if (!alive) await stop()
      } catch {
        if (alive) setCamErr(t('lib.scan_cam'))
      }
    })()
    return () => { alive = false; void stop?.() }
  }, [t])

  return (
    <div className="app-modal fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-2xl p-5 shadow-2xl" style={{ background: 'var(--color-surface)' }} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-bold"><Camera size={20} className="text-primary" /> {t('lib.scan_title')}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:text-gray-600" aria-label={t('cw.cancel')}><X size={20} /></button>
        </div>
        <p className="mb-3 text-xs text-gray-500">{t('lib.scan_hint')}</p>
        {(camErr || error) && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {error || camErr}
          </div>
        )}
        <div id="book-scan-view" className="mb-4 max-h-[42dvh] min-h-[180px] overflow-hidden rounded-xl bg-black/80 [&_video]:max-h-[42dvh] [&_video]:object-cover" />
        <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) onCode(manual.trim()) }} className="flex gap-2 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder={t('lib.scan_manual')} maxLength={80}
            className="flex-1 rounded-xl border px-3 py-2 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
          <button className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white">{t('lib.scan_find')}</button>
        </form>
        <button type="button" onClick={onClose} className="mt-3 w-full rounded-xl border py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--color-border)' }}>{t('lib.scan_close')}</button>
      </div>
    </div>
  )
}
