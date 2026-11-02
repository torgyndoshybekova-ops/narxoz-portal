'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

const readTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') as 'light' | 'dark'
// тема меняется атрибутом data-theme на html — следим за ним
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  window.addEventListener('portal-theme-change', cb)
  return () => { mo.disconnect(); window.removeEventListener('portal-theme-change', cb) }
}

export default function ThemeToggle() {
  const { t } = useI18n()
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => 'light' as const)

  useEffect(() => {
    const before = () => {
      const html = document.documentElement
      html.dataset.printRestore = html.dataset.theme || 'light'
      html.dataset.theme = 'light'
    }
    const after = () => {
      const html = document.documentElement
      html.dataset.theme = html.dataset.printRestore || 'light'
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t('log.22')}
      title={theme === 'dark' ? t('log.23') : t('log.24')}
      className="no-print"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 84,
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
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
