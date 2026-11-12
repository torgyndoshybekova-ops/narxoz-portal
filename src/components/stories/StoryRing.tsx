'use client'

// Цветное кольцо вокруг аватара, если у человека есть сторис (серое — уже посмотрел). Нажатие открывает сторис.
import { useI18n } from '@/lib/i18n/client'
import { openStories, RING_UNSEEN, useStoryRing } from '@/lib/stories'

export default function StoryRing({ userId, size }: { userId: string; size: number }) {
  const { t } = useI18n()
  const state = useStoryRing(userId)
  if (!state) return null
  const w = size >= 64 ? 3 : 2.5
  return (
    <button
      type="button"
      aria-label={t('st.open')}
      title={t('st.open')}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        openStories([userId], userId)
      }}
      className="absolute rounded-full"
      style={{
        inset: -(w + 2),
        background: state === 'unseen' ? RING_UNSEEN : 'color-mix(in srgb, var(--color-ink, #888) 28%, transparent)',
        WebkitMask: `radial-gradient(farthest-side, transparent calc(100% - ${w}px), #000 calc(100% - ${w - 0.5}px))`,
        mask: `radial-gradient(farthest-side, transparent calc(100% - ${w}px), #000 calc(100% - ${w - 0.5}px))`,
      }}
    />
  )
}
