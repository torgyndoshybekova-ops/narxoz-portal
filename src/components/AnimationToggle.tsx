'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sparkles, Feather, SquareDashed, Check } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { applyAnimMode, readAnimMode, type AnimMode } from '@/lib/animMode'

// Кнопка выбирает, сколько движения в портале: «Все» / «Спокойно» / «Выкл».
//   Спокойно — фон не двигается, нет заставки, повторяющиеся мигания и пульсации проигрывают один раз
//              (то, что режет глаза), а плавные появления, раскрытия и робот остаются.
//   Выкл     — всё сразу в конечном состоянии, как раньше.
// Выбор хранится в браузере и ставится на <html data-anim="calm|off"> ещё до отрисовки (см. layout).
// Выключение красивое: сначала декоративные элементы плавно гаснут, потом анимации останавливаются.

const MODES: { id: AnimMode; Icon: typeof Sparkles }[] = [
  { id: 'on', Icon: Sparkles },
  { id: 'calm', Icon: Feather },
  { id: 'off', Icon: SquareDashed },
]

export default function AnimationToggle() {
  const { t } = useI18n()
  const [mode, setMode] = useState<AnimMode>('on')
  const [toast, setToast] = useState<string | null>(null)
  const [burst, setBurst] = useState(0)
  const [menu, setMenu] = useState<{ top: number; left?: number; right?: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- значение из localStorage, на сервере его нет
    setMode(readAnimMode())
  }, [])

  // меню: закрыть по Esc, нажатию мимо, прокрутке и повороту экрана
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close()
        btn.current?.focus()
      }
    }
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement
      if (!el.closest('.anim-menu') && !el.closest('.anim-toggle')) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close)
    }
  }, [menu])

  function openMenu() {
    if (menu) return setMenu(null)
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    // кнопки можно перетащить к любому краю — меню открывается в сторону середины экрана
    const top = Math.min(Math.max(r.top + r.height / 2, 110), window.innerHeight - 110)
    setMenu(r.left + r.width / 2 > window.innerWidth / 2 ? { top, right: window.innerWidth - r.left + 10 } : { top, left: r.right + 10 })
  }

  function choose(next: AnimMode) {
    setMenu(null)
    btn.current?.focus()
    if (next === mode) return
    const prev = mode
    setMode(next)
    setBurst((n) => n + 1)
    try {
      localStorage.setItem('portal-anim', next)
    } catch {}
    applyAnimMode(next, prev)
    window.dispatchEvent(new Event('portal-anim-change'))
    setToast(t(next === 'on' ? 'anim.on' : next === 'calm' ? 'anim.calm_on' : 'anim.off'))
    setTimeout(() => setToast(null), 1800)
  }

  const Cur = MODES.find((m) => m.id === mode)!.Icon

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={openMenu}
        aria-label={t('anim.title')}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        title={t('anim.title')}
        className="anim-toggle no-print"
        data-mode={mode}
        style={{
          position: 'relative',
          width: 40,
          height: 40,
          borderRadius: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--color-surface)',
          color: mode === 'off' ? 'var(--color-gray-400, #8C877F)' : 'var(--color-ink)',
          border: '1px solid var(--color-border)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          cursor: 'pointer',
        }}
      >
        <span key={burst} className={burst ? 'anim-icon' : undefined} style={{ display: 'inline-flex' }}>
          <Cur size={18} />
        </span>
        {burst > 0 && mode === 'on' && (
          <span key={`b${burst}`} className="anim-burst" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45}deg` }} />)}
          </span>
        )}
      </button>
      {menu &&
        createPortal(
          <div className="anim-menu no-print" role="menu" aria-label={t('anim.title')} style={{ top: menu.top, left: menu.left, right: menu.right }}>
            <p className="anim-menu-h">{t('anim.title')}</p>
            {MODES.map(({ id, Icon }, i) => (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={id === mode}
                className="anim-menu-item"
                autoFocus={id === mode}
                onClick={() => choose(id)}
                onKeyDown={(e) => {
                  // стрелки — по пунктам меню
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                  e.preventDefault()
                  const items = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('.anim-menu-item')
                  if (!items) return
                  items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
                }}
              >
                <span className="anim-menu-ic"><Icon size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{t(`anim.m_${id}`)}</span>
                  <span className="block text-xs leading-snug opacity-70">{t(`anim.m_${id}_d`)}</span>
                </span>
                {id === mode && <Check size={16} className="shrink-0" style={{ color: 'var(--color-primary)' }} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
      {toast && (
        <div className="anim-toast no-print" role="status">{toast}</div>
      )}
    </>
  )
}
