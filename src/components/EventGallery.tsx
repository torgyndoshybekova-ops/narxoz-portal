'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Фото поста (до 4 штук) или цветная плашка с эмодзи, если фото нет.
export default function EventGallery({
  images = [],
  emoji,
  color = 'var(--color-primary)',
  compact = false,
}: {
  images?: string[]
  emoji: string
  color?: string
  compact?: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)

  if (images.length === 0) {
    return (
      <div
        className={`${compact ? 'h-20 text-4xl' : 'h-36 text-6xl'} flex items-center justify-center`}
        style={{ background: `linear-gradient(135deg, ${color}, #1a0a0d)` }}
      >
        {emoji}
      </div>
    )
  }

  const h = compact ? 'h-28' : images.length === 1 ? 'h-64 sm:h-72' : 'h-48'
  return (
    <>
      <div className={`grid gap-0.5 ${images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {images.map((src, i) => (
          <button
            key={src}
            type="button"
            onClick={() => setOpen(src)}
            className={`${h} ${images.length === 3 && i === 0 ? 'col-span-2' : ''} overflow-hidden`}
            aria-label={t('ev.39')}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={t('ev.40')} loading="lazy" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      {open && (
        <div className="app-modal fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4" onClick={() => setOpen(null)}>
          <button type="button" aria-label={t('msg.47')} className="absolute top-4 right-4 text-white p-2" onClick={() => setOpen(null)}>
            <X size={24} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open} alt={t('ev.40')} className="max-w-full max-h-full object-contain rounded-md" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  )
}
