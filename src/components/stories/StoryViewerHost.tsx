'use client'

// Один просмотрщик сторис на всё приложение: открывается событием openStories() из любого места
// (кольцо у аватара в чатах/контактах, лента в «Мероприятиях»).
import { useCallback, useEffect, useState } from 'react'
import StoryViewer from './StoryViewer'

export default function StoryViewerHost() {
  const [open, setOpen] = useState<{ authors: string[]; start: string } | null>(null)
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ authors: string[]; start: string }>).detail
      if (d?.authors?.length) setOpen({ authors: d.authors, start: d.start })
    }
    window.addEventListener('nx-open-stories', h)
    return () => window.removeEventListener('nx-open-stories', h)
  }, [])
  const close = useCallback(() => setOpen(null), [])
  if (!open) return null
  return <StoryViewer authors={open.authors} start={open.start} onClose={close} />
}
