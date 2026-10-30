'use client'

import { useEffect, useState } from 'react'
import { Sparkles, SquareDashed } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Кнопка включает и выключает анимацию фона. Выбор запоминается в браузере.
export default function AnimationToggle() {
  const { t } = useI18n()
  const [on, setOn] = useState(true)

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOn(localStorage.getItem('portal-anim') !== 'off')
    } catch {}
  }, [])

  function toggle() {
    const next = !on
    setOn(next)
    try {
      localStorage.setItem('portal-anim', next ? 'on' : 'off')
    } catch {}
    window.dispatchEvent(new Event('portal-anim-change'))
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t('log.18')}
      title={on ? t('log.19') : t('log.20')}
      className="no-print"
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
        color: 'var(--color-ink)',
        border: '1px solid var(--color-border)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        cursor: 'pointer',
      }}
    >
      {on ? <Sparkles size={18} /> : <SquareDashed size={18} />}
    </button>
  )
}
