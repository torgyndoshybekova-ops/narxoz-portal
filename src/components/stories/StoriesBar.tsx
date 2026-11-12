'use client'

// Лента сторис сверху «Мероприятий»: кружки авторов (цветное кольцо — есть непросмотренные), «+» — выложить свою.
import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import Avatar from '@/components/Avatar'
import { RING_UNSEEN, openStories, useStoryAuthors } from '@/lib/stories'
import StoryComposer, { type StoryCommunity } from './StoryComposer'

type P = { id: string; full_name: string | null; avatar_url: string | null; role: string }

export default function StoriesBar({ me, canPost, communities }: { me: string; canPost: boolean; communities: StoryCommunity[] }) {
  const { t } = useI18n()
  const authors = useStoryAuthors()
  const [people, setPeople] = useState<Record<string, P>>({})
  const [composing, setComposing] = useState(false)

  // имена и аватары авторов — догружаем только недостающих
  const ids = useMemo(() => [...authors.keys()], [authors])
  useEffect(() => {
    const missing = ids.filter((id) => !people[id])
    if (!missing.length) return
    let alive = true
    void createClient().from('profiles').select('id, full_name, avatar_url, role').in('id', missing).then(({ data }) => {
      if (alive && data) setPeople((p) => ({ ...p, ...Object.fromEntries((data as P[]).map((x) => [x.id, x])) }))
    })
    return () => { alive = false }
  }, [ids, people])

  // порядок: свои первыми, потом непросмотренные, потом просмотренные
  const order = [...ids].sort((a, b) => Number(b === me) - Number(a === me) || Number(authors.get(b) === 'unseen') - Number(authors.get(a) === 'unseen'))
  if (!order.length && !canPost) return null

  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 pt-1 [scrollbar-width:none]">
      {canPost && (
        <button type="button" onClick={() => setComposing(true)} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
          <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-dashed" style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}>
            <Plus size={24} />
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium">{t('st.add')}</span>
        </button>
      )}
      {order.map((id) => {
        const p = people[id]
        const unseen = authors.get(id) === 'unseen'
        return (
          <button key={id} type="button" onClick={() => openStories(order, id)} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
            <span className="rounded-full p-[3px]" style={{ background: unseen ? RING_UNSEEN : 'color-mix(in srgb, var(--color-ink, #888) 25%, transparent)' }}>
              <span className="block rounded-full p-[2px]" style={{ background: 'var(--color-bg)' }}>
                <Avatar name={p?.full_name || '?'} role={p?.role} avatarUrl={p?.avatar_url} size={50} />
              </span>
            </span>
            <span className={`w-full truncate text-center text-[11px] ${unseen ? 'font-semibold' : 'opacity-70'}`}>
              {id === me ? t('st.mine') : (p?.full_name || '…').split(' ')[0]}
            </span>
          </button>
        )
      })}
      {composing && <StoryComposer communities={communities} onClose={() => setComposing(false)} />}
    </div>
  )
}
