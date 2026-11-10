'use client'

import { useIsClient } from '@/lib/useIsClient'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Reply, Copy, Trash2, Plus, Forward, Pin, PinOff, Star, StarOff, Info, CheckSquare } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

const EMOJIS = ['👍', '❤️', '🔥', '😂', '😮', '🙏']

const CSS = `
@keyframes msOverlay{0%{opacity:0}100%{opacity:1}}
@keyframes msBar{0%{opacity:0;transform:scale(.8) translate3d(0,8px,0)}100%{opacity:1;transform:scale(1) translate3d(0,0,0)}}
@keyframes msEmoji{0%{opacity:0;transform:scale(.3)}70%{transform:scale(1.2)}100%{opacity:1;transform:scale(1)}}
@keyframes msCard{0%{opacity:0;transform:scale(.9) translate3d(0,-6px,0)}100%{opacity:1;transform:scale(1) translate3d(0,0,0)}}
.ms-overlay,.ms-spot{animation:msOverlay .18s ease both}
.ms-bar{animation:msBar .24s cubic-bezier(.16,1,.3,1) both}
.ms-emoji{animation:msEmoji .32s cubic-bezier(.16,1,.3,1) both}
.ms-card{animation:msCard .24s cubic-bezier(.16,1,.3,1) .04s both}
@keyframes msgFlash{0%,100%{box-shadow:0 0 0 0 transparent}25%,60%{box-shadow:0 0 0 4px color-mix(in srgb,var(--color-primary) 45%,transparent)}}
.msg-flash .msg-press{animation:msgFlash 1.5s ease both}
@media (hover:none){.msg-press{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}}
@media (prefers-reduced-motion:reduce){.ms-spot,.ms-overlay,.ms-bar,.ms-emoji,.ms-card{animation:none!important}}
`

export function useLongPress<T>(onFire: (item: T, rect: DOMRect) => void, delay = 400) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef({ x: 0, y: 0 })
  const fired = useRef(false)
  const cb = useRef(onFire)
  // свежий обработчик — после отрисовки, а не во время неё
  useEffect(() => { cb.current = onFire })

  const cancel = () => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }

  useEffect(() => cancel, [])

  return {
    bind: (item: T) => ({
      onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
        const el = e.currentTarget
        const t = e.touches[0]
        start.current = { x: t.clientX, y: t.clientY }
        cancel()
        timer.current = setTimeout(() => {
          timer.current = null
          fired.current = true
          try { navigator.vibrate?.(12) } catch {}
          cb.current(item, el.getBoundingClientRect())
        }, delay)
      },
      onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
        const t = e.touches[0]
        if (Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 10) cancel()
      },
      onTouchEnd: () => {
        cancel()
        if (fired.current) setTimeout(() => { fired.current = false }, 400)
      },
      onTouchCancel: () => {
        cancel()
        fired.current = false
      },
      onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
        if (window.matchMedia('(hover: none)').matches) return e.preventDefault()
        // компьютер: правый клик по сообщению — меню действий (переслать, закрепить, избранное…)
        if (window.getSelection()?.toString()) return // выделили текст — оставляем обычное меню браузера
        e.preventDefault()
        cb.current(item, e.currentTarget.getBoundingClientRect())
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (fired.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
    }),
  }
}

type Props = {
  open: boolean
  rect: DOMRect | null
  mine: boolean
  myReactions: string[]
  canCopy: boolean
  canDelete: boolean
  onReact: (emoji: string) => void
  onReply: () => void
  onCopy: () => void
  onDelete: () => void
  onMore: () => void
  onClose: () => void
  // как в WhatsApp (необязательные: чат подключает, что умеет)
  onForward?: () => void
  onPin?: () => void
  pinned?: boolean
  onStar?: () => void
  starred?: boolean
  onInfo?: () => void
  onSelect?: () => void
}

type Row = { key: string; label: string; Icon: typeof Reply; run: () => void; danger: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))

export default function MessageSheet({
  open, rect, mine, myReactions, canCopy, canDelete,
  onReact, onReply, onCopy, onDelete, onMore, onClose,
  onForward, onPin, pinned, onStar, starred, onInfo, onSelect,
}: Props) {
  const { t } = useI18n()
  const mounted = useIsClient()
  const openedAt = useRef(0)

  useEffect(() => {
    if (open) {
      openedAt.current = Date.now()
      // долгое нажатие на iPhone иногда начинает выделять текст страницы — снимаем выделение
      try { window.getSelection()?.removeAllRanges() } catch {}
    }
  }, [open])

  if (!mounted) return null

  let content = null
  if (open && rect) {
    const vw = window.innerWidth
    // видимая высота: на iPhone панель Safari и клавиатура съедают часть innerHeight
    const vh = window.visualViewport ? Math.min(window.innerHeight, window.visualViewport.height) : window.innerHeight
    const barW = Math.min(332, vw - 24)
    const barH = 52
    const cardW = 236

    // порядок как в WhatsApp: ответить, скопировать, переслать, закрепить, избранное, данные, выбрать, удалить
    const opt = (cond: unknown, row: Row) => (cond ? [row] : [])
    const rows: Row[] = [
      { key: 'reply', label: t('adm.80'), Icon: Reply, run: onReply, danger: false },
      ...opt(canCopy, { key: 'copy', label: t('msg.89'), Icon: Copy, run: onCopy, danger: false }),
      ...opt(onForward, { key: 'fwd', label: t('chat.forward'), Icon: Forward, run: onForward!, danger: false }),
      ...opt(onPin, { key: 'pin', label: t(pinned ? 'chat.unpin' : 'chat.pin'), Icon: pinned ? PinOff : Pin, run: onPin!, danger: false }),
      ...opt(onStar, { key: 'star', label: t(starred ? 'chat.unstar' : 'chat.star'), Icon: starred ? StarOff : Star, run: onStar!, danger: false }),
      ...opt(onInfo, { key: 'info', label: t('chat.info'), Icon: Info, run: onInfo!, danger: false }),
      ...opt(onSelect, { key: 'sel', label: t('chat.select'), Icon: CheckSquare, run: onSelect!, danger: false }),
      ...opt(canDelete, { key: 'del', label: t('msg.27'), Icon: Trash2, run: onDelete, danger: true }),
    ]
    // много пунктов — строки чуть ниже, чтобы меню влезало на телефон
    const rowH = rows.length > 5 ? 42 : 46
    const cardH = rows.length * rowH + 8

    // как в WhatsApp: реакции — над сообщением, меню — под ним. Если места не хватает, реакции и меню
    // идут одной стопкой (реакции сверху, меню снизу) там, где помещаются, — они никогда не налезают друг на друга
    let barTop: number
    let cardTop: number
    if (rect.top - barH - 8 >= 12 && rect.bottom + 8 + cardH <= vh - 12) {
      barTop = rect.top - barH - 8
      cardTop = rect.bottom + 8
    } else {
      const stack = barH + 8 + cardH
      const below = rect.bottom + 8
      const above = rect.top - 8 - stack
      const top = below + stack <= vh - 12 ? below : above >= 12 ? above : clamp(vh - stack - 12, 12, vh)
      barTop = top
      cardTop = top + barH + 8
    }
    const barAbove = barTop < rect.top
    const barLeft = clamp(mine ? rect.right - barW : rect.left, 12, vw - barW - 12)
    const cardLeft = clamp(mine ? rect.right - cardW : rect.left, 12, vw - cardW - 12)

    const panel = {
      background: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      color: 'var(--color-ink)',
      boxShadow: '0 20px 40px -10px rgba(0,0,0,0.5)',
    }

    content = (
      <>
        <div
          className="ms-overlay fixed inset-0 z-[9998]"
          style={{ background: 'transparent', touchAction: 'none' }}
          onClick={() => {
            if (Date.now() - openedAt.current > 400) onClose()
          }}
        />
        {/* затемняем всё, кроме нажатого сообщения: оно остаётся ярким, как в WhatsApp */}
        <div
          className="ms-spot pointer-events-none fixed z-[9998] rounded-[18px]"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8, boxShadow: '0 0 0 200vmax rgba(0,0,0,0.45)' }}
        />

        <div
          className="ms-bar fixed z-[9999] flex items-center justify-between rounded-full px-1.5"
          style={{
            ...panel,
            left: barLeft,
            top: barTop,
            width: barW,
            height: barH,
            transformOrigin: `${mine ? 'right' : 'left'} ${barAbove ? 'bottom' : 'top'}`,
          }}
        >
          {EMOJIS.map((emoji, i) => {
            const active = myReactions.includes(emoji)
            return (
              <button
                key={emoji}
                onClick={() => onReact(emoji)}
                className="ms-emoji flex h-11 w-11 items-center justify-center rounded-full text-2xl"
                style={{
                  animationDelay: `${i * 30}ms`,
                  background: active ? 'rgba(200,50,59,0.28)' : 'transparent',
                }}
                aria-label={emoji}
              >
                {emoji}
              </button>
            )
          })}
          <button
            onClick={onMore}
            className="ms-emoji flex h-11 w-11 items-center justify-center rounded-full"
            style={{ animationDelay: `${EMOJIS.length * 30}ms`, background: 'var(--color-bg)' }}
            aria-label={t('msg.90')}
          >
            <Plus size={18} />
          </button>
        </div>

        <div
          className="ms-card fixed z-[9999] overflow-hidden rounded-2xl"
          style={{
            ...panel,
            left: cardLeft,
            top: cardTop,
            width: cardW,
            padding: '4px 0',
            transformOrigin: `${mine ? 'right' : 'left'} top`,
          }}
        >
          {rows.map((r, i) => (
            <button
              key={r.key}
              onClick={r.run}
              className="flex w-full items-center gap-3 px-4 text-left text-sm font-medium"
              style={{
                height: rowH,
                color: r.danger ? '#ef4444' : 'var(--color-ink)',
                borderTop: i ? '1px solid var(--color-border)' : 'none',
              }}
            >
              <r.Icon size={17} />
              {r.label}
            </button>
          ))}
        </div>
      </>
    )
  }

  return createPortal(
    <>
      <style>{CSS}</style>
      {content}
    </>,
    document.body
  )
}
