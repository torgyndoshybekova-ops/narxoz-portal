'use client'

import { useEffect, useState } from 'react'
import { Sparkles, SquareDashed } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Кнопка включает и выключает анимацию всего портала (фон, витрина на входе, заставка, столовая…).
// Выбор запоминается в браузере и ставится на <html data-anim="off"> ещё до отрисовки (см. layout).
// Выключение красивое: сначала декоративные элементы плавно гаснут, потом анимации останавливаются.
export default function AnimationToggle() {
  const { t } = useI18n()
  const [on, setOn] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [burst, setBurst] = useState(0)

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOn(localStorage.getItem('portal-anim') !== 'off')
    } catch {}
  }, [])

  function toggle() {
    const next = !on
    const html = document.documentElement
    setOn(next)
    setBurst((n) => n + 1)
    try {
      localStorage.setItem('portal-anim', next ? 'on' : 'off')
    } catch {}
    if (next) {
      // включаем: анимации запускаются, декор плавно проявляется
      html.dataset.anim = 'waking'
      requestAnimationFrame(() => requestAnimationFrame(() => delete html.dataset.anim))
    } else {
      // выключаем: 0,6 с декор гаснет, затем всё замирает в конечном состоянии
      html.dataset.anim = 'leaving'
      setTimeout(() => {
        if (localStorage.getItem('portal-anim') === 'off') html.dataset.anim = 'off'
      }, 600)
    }
    window.dispatchEvent(new Event('portal-anim-change'))
    setToast(next ? t('anim.on') : t('anim.off'))
    setTimeout(() => setToast(null), 1800)
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-label={t('log.18')}
        aria-pressed={!on}
        title={on ? t('log.19') : t('log.20')}
        className="anim-toggle no-print"
        style={{
          position: 'fixed',
          right: 16,
          bottom: 132,
          zIndex: 60,
          width: 40,
          height: 40,
          borderRadius: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--color-surface)',
          color: on ? 'var(--color-ink)' : 'var(--color-gray-400, #8C877F)',
          border: '1px solid var(--color-border)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          cursor: 'pointer',
        }}
      >
        <span key={burst} className={burst ? 'anim-icon' : undefined} style={{ display: 'inline-flex' }}>
          {on ? <Sparkles size={18} /> : <SquareDashed size={18} />}
        </span>
        {burst > 0 && on && (
          <span key={`b${burst}`} className="anim-burst" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45}deg` }} />)}
          </span>
        )}
      </button>
      {toast && (
        <div className="anim-toast no-print" role="status">{toast}</div>
      )}
    </>
  )
}
