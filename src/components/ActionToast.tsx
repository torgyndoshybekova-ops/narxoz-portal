'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, AlertTriangle, X } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'

type Toast = { kind: 'ok' | 'err'; text: string; id: string }

// Сообщение после действия (?ok= / ?err=) и прокрутка к изменённому элементу (?hl=).
export default function ActionToast() {
  const sp = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useI18n()
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    const ok = sp.get('ok')
    const err = sp.get('err')
    const hl = sp.get('hl')
    if (!ok && !err && !hl) return
    const stamp = sp.get('t') || String(Date.now())
    // текст: ключ перевода fb.* или готовая строка
    const tr = (s: string) => (s.startsWith('fb.') ? t(s as Key) : s)
    const next: Toast | null = err ? { kind: 'err', text: err.startsWith('fb.') ? tr(err) : dbMsg(err, t), id: stamp } : ok ? { kind: 'ok', text: tr(ok), id: stamp } : null
    // показываем в следующем кадре, чтобы не вызывать setState синхронно в эффекте
    const raf = requestAnimationFrame(() => {
      if (next) setToast(next)
      if (hl) {
        const el = document.getElementById(hl)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          el.classList.remove('fb-flash')
          void el.offsetWidth
          el.classList.add('fb-flash')
          setTimeout(() => el.classList.remove('fb-flash'), 2600)
        }
      } else {
        // без конкретного элемента — поднимаем страницу к началу, где видно результат
        document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
    // убираем служебные параметры из адреса, не прокручивая страницу
    const rest = new URLSearchParams(sp.toString())
    for (const k of ['ok', 'err', 'hl', 't']) rest.delete(k)
    const q = rest.toString()
    router.replace(pathname + (q ? '?' + q : ''), { scroll: false })
    return () => cancelAnimationFrame(raf)
  }, [sp, pathname, router, t])

  // сообщения из браузерного кода: notify() / notifyError() из '@/lib/notify'
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; kind: 'ok' | 'err' }>).detail
      if (!d?.text) return
      setToast({ kind: d.kind, text: d.text.startsWith('fb.') ? t(d.text as Key) : d.text, id: String(Date.now()) })
    }
    window.addEventListener('narxoz:toast', on)
    return () => window.removeEventListener('narxoz:toast', on)
  }, [t])

  useEffect(() => {
    if (!toast) return
    const h = setTimeout(() => setToast(null), toast.kind === 'err' ? 6000 : 3500)
    return () => clearTimeout(h)
  }, [toast])

  if (!toast) return null
  return (
    <div key={toast.id} role={toast.kind === 'err' ? 'alert' : 'status'} className={`fb-toast ${toast.kind === 'err' ? 'fb-err' : 'fb-ok'}`}>
      {toast.kind === 'err' ? <AlertTriangle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="shrink-0" />}
      <span className="min-w-0 flex-1">{toast.text}</span>
      <button onClick={() => setToast(null)} className="shrink-0 opacity-60 hover:opacity-100" aria-label="×"><X size={16} /></button>
    </div>
  )
}
