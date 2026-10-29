'use client'

import { useEffect, useState } from 'react'
import { Send, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Comment = {
  id: string
  user_id: string
  content: string
  created_at: string
  profiles: { full_name: string | null } | { full_name: string | null }[] | null
}

function nameOf(c: Comment) {
  const p = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles
  return p?.full_name || 'Пользователь'
}

export default function EventComments({ eventId, userId, onCount }: { eventId: string; userId: string; onCount: (n: number) => void }) {
  const [items, setItems] = useState<Comment[]>([])
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    createClient().from('event_comments').select('id, user_id, content, created_at, profiles(full_name)')
      .eq('event_id', eventId).order('created_at', { ascending: true })
      .then(({ data }) => {
        if (!alive) return
        const list = (data as unknown as Comment[]) || []
        setItems(list)
        onCount(list.length)
      })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setErr(null)
    const { data, error } = await createClient().from('event_comments')
      .insert({ event_id: eventId, user_id: userId, content })
      .select('id, user_id, content, created_at, profiles(full_name)').single()
    if (error || !data) { setErr('Не удалось отправить: ' + (error?.message || '')); return }
    const next = [...items, data as unknown as Comment]
    setItems(next); onCount(next.length); setText('')
  }

  async function remove(id: string) {
    const { error } = await createClient().from('event_comments').delete().eq('id', id)
    if (error) return
    const next = items.filter((c) => c.id !== id)
    setItems(next); onCount(next.length)
  }

  return (
    <div className="space-y-2 pt-2">
      {items.map((c) => (
        <div key={c.id} className="flex items-start gap-2 text-sm">
          <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium shrink-0"
            style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
            {nameOf(c).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-medium">{nameOf(c)}</span>{' '}
            <span className="whitespace-pre-wrap break-words">{c.content}</span>
          </div>
          {c.user_id === userId && (
            <button type="button" onClick={() => remove(c.id)} aria-label="Удалить" className="text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
          )}
        </div>
      ))}
      {items.length === 0 && <p className="text-xs text-gray-400">Комментариев пока нет — напишите первым.</p>}
      <form onSubmit={send} className="flex gap-2 pt-1">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Добавить комментарий..."
          className="flex-1 min-w-0 rounded-full border px-3 py-1.5 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
        <button aria-label="Отправить" className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--color-primary)', color: '#fff' }}>
          <Send size={15} />
        </button>
      </form>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  )
}
