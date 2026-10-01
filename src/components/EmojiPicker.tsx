'use client'

import React from 'react'

const EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '🙏', '👏']

export default function EmojiPicker({
  onSelect,
  onClose,
}: {
  onSelect: (emoji: string) => void
  onClose?: () => void
}) {
  return (
    <div className="flex items-center gap-1 p-1.5 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-full shadow-lg z-20 animate-in fade-in zoom-in-95 duration-150">
      {EMOJIS.map((emoji) => (
        <button
          key={emoji}
          onClick={(e) => {
            e.stopPropagation()
            onSelect(emoji)
            onClose?.()
          }}
          className="w-7 h-7 flex items-center justify-center hover:scale-125 transition-transform text-base rounded-full hover:bg-white/10"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
}
