'use client'

import { useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { QrCode, X, Printer, Download } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// QR книги рисуется прямо в браузере (без внешних сайтов) — работает и без интернета.
// Содержимое: NARXOZ_BOOK_<id>; сканер каталога понимает этот формат.
export function bookQrSvg(bookId: string) {
  const qr = qrcode(0, 'M')
  qr.addData(`NARXOZ_BOOK_${bookId}`)
  qr.make()
  return qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true })
}

export default function BookQrButton({ bookId, title, author }: { bookId: string; title: string; author: string | null }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const svg = useMemo(() => (open ? bookQrSvg(bookId) : ''), [open, bookId])

  function download() {
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `qr-${title.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40)}.svg`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  // наклейка для печати: QR + название, в отдельном окне без интерфейса портала
  function print() {
    const w = window.open('', '_blank', 'width=420,height=560')
    if (!w) return
    const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
      <style>body{font-family:system-ui,sans-serif;text-align:center;margin:24px}svg{width:240px;height:240px}h1{font-size:16px;margin:8px 0 2px}p{font-size:12px;color:#555;margin:0}</style>
      ${svg}<h1>${esc(title)}</h1><p>${esc(author || '')}</p><p style="margin-top:6px;font-size:10px;color:#999">Narxoz Library</p>`)
    w.document.close()
    // печать вызываем отсюда: встроенный <script> в новом окне строгий CSP не выполнит
    w.focus()
    setTimeout(() => w.print(), 150)
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t('ev.71')}
        className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition shadow-sm">
        <QrCode size={15} className="text-primary" /> {t('ev.72')}
      </button>
      {open && (
        <div className="app-modal fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="w-full max-w-xs rounded-2xl p-5 text-center shadow-2xl" style={{ background: 'var(--color-surface)' }} onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2 text-left">
              <div className="min-w-0">
                <p className="truncate font-bold">{title}</p>
                <p className="truncate text-xs text-gray-500">{author || ''}</p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-gray-400 hover:text-gray-600" aria-label="×"><X size={18} /></button>
            </div>
            {/* белый фон обязателен: камера плохо читает QR на тёмном */}
            <div className="mx-auto w-56 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-2 text-[11px] text-gray-500">{t('lib.qr_hint')}</p>
            <div className="mt-3 flex justify-center gap-2">
              <button onClick={print} className="flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white"><Printer size={14} /> {t('lib.qr_print')}</button>
              <button onClick={download} className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold" style={{ borderColor: 'var(--color-border)' }}><Download size={14} /> {t('lib.qr_download')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
