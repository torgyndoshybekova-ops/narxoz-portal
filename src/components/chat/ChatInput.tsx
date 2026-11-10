'use client'

// Поле ввода сообщения, как в WhatsApp: длинный текст переносится вниз, поле растёт до ~6 строк, дальше — прокрутка.
// На компьютере Enter отправляет, Shift+Enter — новая строка. На телефоне Enter — новая строка, отправка — кнопкой.
import { useEffect, useRef } from 'react'

const MAX_H = 144 // ≈ 6 строк

export default function ChatInput({ value, onChange, onSend, placeholder, className, style }: {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  placeholder?: string
  className?: string
  style?: React.CSSProperties
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // высота по содержимому (и сброс после отправки)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, MAX_H) + 'px'
    el.style.overflowY = el.scrollHeight > MAX_H ? 'auto' : 'hidden'
  }, [value])

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    // сенсорный экран: Enter переносит строку
    if (window.matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    onSend()
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      enterKeyHint="enter"
      className={`resize-none leading-snug ${className || ''}`}
      style={{ maxHeight: MAX_H, ...style }}
    />
  )
}
