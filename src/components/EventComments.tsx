'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { CornerDownRight, Send, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import type { TFn } from '@/lib/i18n/dict'

type Comment = {
  id: string
  user_id: string
  parent_id: string | null
  content: string
  created_at: string
  profiles: { full_name: string | null } | { full_name: string | null }[] | null
}
type Person = { id: string; full_name: string | null }

const SELECT = 'id, user_id, parent_id, content, created_at, profiles(full_name)'

function nameOf(c: Comment, t: TFn) {
  const p = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles
  return p?.full_name || t('msg.16')
}

// «@[Имя Фамилия]» в тексте показываем как выделенное «@Имя Фамилия»
function Text({ value }: { value: string }) {
  return (
    <>
      {value.split(/(@\[[^\]]{1,60}\])/g).map((part, i) =>
        part.startsWith('@[') ? (
          <strong key={i} style={{ color: 'var(--color-primary)' }}>@{part.slice(2, -1)}</strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  )
}

export default function EventComments({ eventId, userId, onCount }: { eventId: string; userId: string; onCount: (n: number) => void }) {
  const { t } = useI18n()
  const [items, setItems] = useState<Comment[]>([])
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [mentioned, setMentioned] = useState<Person[]>([])
  const [suggest, setSuggest] = useState<Person[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    createClient().from('event_comments').select(SELECT)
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

  // подсказки людей после «@» в конце текста
  const query = text.match(/@([^\s@[\]]{1,30})$/)?.[1] ?? null
  useEffect(() => {
    if (!query) return
    let alive = true
    const t = setTimeout(() => {
      createClient().from('profiles').select('id, full_name').ilike('full_name', `%${query}%`)
        .neq('id', userId).limit(5)
        .then(({ data }) => { if (alive) setSuggest((data as Person[]) || []) })
    }, 200)
    return () => { alive = false; clearTimeout(t) }
  }, [query, userId])

  function pick(p: Person) {
    const name = (p.full_name || t('msg.16')).replace(/[\]\[]/g, '')
    setText((t) => t.replace(/@([^\s@[\]]{1,30})$/, `@[${name}] `))
    setMentioned((m) => (m.some((x) => x.id === p.id) || m.length >= 5 ? m : [...m, { id: p.id, full_name: name }]))
    setSuggest([])
    inputRef.current?.focus()
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setErr(null)
    const ids = mentioned.filter((m) => content.includes(`@[${m.full_name}]`)).map((m) => m.id)
    const { data, error } = await createClient().from('event_comments')
      .insert({ event_id: eventId, user_id: userId, content, parent_id: replyTo?.id ?? null, mentions: ids })
      .select(SELECT).single()
    if (error || !data) { setErr(t('msg.17') + (dbMsg(error?.message, t) || '')); return }
    const next = [...items, data as unknown as Comment]
    setItems(next); onCount(next.length); setText(''); setReplyTo(null); setMentioned([])
  }

  async function remove(id: string) {
    const { error } = await createClient().from('event_comments').delete().eq('id', id)
    if (error) return
    // ответы удаляются вместе с комментарием
    const next = items.filter((c) => c.id !== id && c.parent_id !== id)
    setItems(next); onCount(next.length)
  }

  function row(c: Comment, isReply: boolean) {
    return (
      <div key={c.id} className={`flex items-start gap-2 text-sm ${isReply ? 'ml-9' : ''}`}>
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium shrink-0"
          style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
          {nameOf(c, t).slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <a href={`/u/${c.user_id}`} className="font-medium hover:underline">{nameOf(c, t)}</a>{' '}
          <span className="whitespace-pre-wrap break-words"><Text value={c.content} /></span>
          {!isReply && (
            <button type="button" onClick={() => { setReplyTo(c); inputRef.current?.focus() }}
              className="block text-xs text-gray-500 mt-0.5">{t('adm.80')}</button>
          )}
        </div>
        {c.user_id === userId && (
          <button type="button" onClick={() => remove(c.id)} aria-label={t('msg.27')} className="text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
        )}
      </div>
    )
  }

  const top = items.filter((c) => !c.parent_id)
  return (
    <div className="space-y-2 pt-2">
      {top.map((c) => (
        <div key={c.id} className="space-y-2">
          {row(c, false)}
          {items.filter((r) => r.parent_id === c.id).map((r) => row(r, true))}
        </div>
      ))}
      {items.length === 0 && <p className="text-xs text-gray-400">{t('ev.30')}</p>}

      {replyTo && (
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <CornerDownRight size={13} /> {t('ev.reply_to', { name: nameOf(replyTo, t) })}
          <button type="button" onClick={() => setReplyTo(null)} aria-label={t('ev.31')} className="ml-auto p-1"><X size={13} /></button>
        </div>
      )}
      <div className="relative">
        {query && suggest.length > 0 && (
          <ul className="absolute bottom-full mb-1 left-0 right-12 z-10 rounded-lg border shadow-md overflow-hidden"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            {suggest.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p)} className="w-full text-left px-3 py-2 text-sm hover:bg-black/5">
                  {p.full_name || t('msg.16')}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={send} className="flex gap-2 pt-1">
          <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            placeholder={replyTo ? t('ev.32') : t('ev.33')}
            className="flex-1 min-w-0 rounded-full border px-3 py-1.5 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
          <button aria-label={t('ev.34')} className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--color-primary)', color: '#fff' }}>
            <Send size={15} />
          </button>
        </form>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  )
}
