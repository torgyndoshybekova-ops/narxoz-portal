'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export default function ThemeToggle() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

    const before = () => {
      const html = document.documentElement
      html.dataset.printRestore = html.dataset.theme || 'light'
      html.dataset.theme = 'light'
    }
    const after = () => {
      const html = document.documentElement
      html.dataset.theme = html.dataset.printRestore || 'light'
    }
    const sync = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
    window.addEventListener('portal-theme-change', sync)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('portal-theme-change', sync)
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`
    setTheme(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Сменить тему"
      title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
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
