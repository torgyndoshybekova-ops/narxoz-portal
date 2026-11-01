'use client'

import { useEffect, useRef, useState } from 'react'
import { Bot, Send, Square, RotateCcw, Sparkles } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'

type Msg = { role: 'user' | 'assistant'; content: string }
const STORE = 'ai-chat-v1'

// Лёгкая разметка: **жирный**, `код`, списки и абзацы — без сторонних библиотек.
function Rich({ text }: { text: string }) {
  const inline = (s: string, k: number) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      ) : part.startsWith('`') && part.endsWith('`') ? (
        <code key={`${k}-${i}`} className="rounded bg-black/5 px-1 text-[0.9em]">{part.slice(1, -1)}</code>
      ) : (
        part
      ),
    )
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        const t = line.trimEnd()
        if (!t.trim()) return <div key={i} className="h-1" />
        const li = t.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/)
        if (li)
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="shrink-0 opacity-60">{/\d/.test(li[1]) ? li[1] : '•'}</span>
              <span>{inline(li[2], i)}</span>
            </div>
          )
        const h = t.match(/^#{1,4}\s+(.*)$/)
        if (h) return <p key={i} className="font-semibold">{inline(h[1], i)}</p>
        return <p key={i}>{inline(t, i)}</p>
      })}
    </div>
  )
}

export default function AiChat({ configured, role, firstName }: { configured: boolean; role: string; firstName: string }) {
  const { t } = useI18n()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const loaded = useRef(false)

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setMsgs(JSON.parse(raw))
    } catch {}
    loaded.current = true
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try {
      sessionStorage.setItem(STORE, JSON.stringify(msgs.slice(-30)))
    } catch {}
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs])

  const suggestions: Key[] =
    role === 'student' ? ['ai.s_weak', 'ai.s_deadlines', 'ai.s_tomorrow', 'ai.s_explain'] : ['ai.s_t_explain', 'ai.s_t_task', 'ai.s_t_plan']

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    setError(null)
    const history: Msg[] = [...msgs, { role: 'user', content: q }]
    setMsgs([...history, { role: 'assistant', content: '' }])
    setInput('')
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: ctrl.signal,
      })
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : t('ai.failed'))
      }
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let acc = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        acc += dec.decode(value, { stream: true })
        setMsgs([...history, { role: 'assistant', content: acc }])
      }
      if (!acc.trim()) throw new Error(t('ai.failed'))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError((e as Error).message || t('ai.failed'))
        setMsgs((m) => (m[m.length - 1]?.role === 'assistant' && !m[m.length - 1].content ? m.slice(0, -1) : m))
      }
    } finally {
      setBusy(false)
      abortRef.current = null
    }
  }

  function reset() {
    abortRef.current?.abort()
    setMsgs([])
    setError(null)
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-3xl flex-col px-3 sm:px-6 lg:h-dvh">
      <header className="flex items-center gap-3 py-4">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
          style={{ background: 'linear-gradient(135deg, #7c3aed, var(--color-primary))' }}
        >
          <Bot size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
            {t('ai.title')}
          </h1>
          <p className="truncate text-xs text-gray-500">{t('ai.subtitle')}</p>
        </div>
        {msgs.length > 0 && (
          <button onClick={reset} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs" style={{ borderColor: 'var(--color-border)' }}>
            <RotateCcw size={13} /> {t('ai.new_chat')}
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto pb-4">
        {!configured && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('ai.no_key')}</div>
        )}

        {msgs.length === 0 && configured && (
          <div className="flex flex-col items-center pt-10 text-center">
            <Sparkles size={30} style={{ color: 'var(--color-primary)' }} />
            <p className="mt-3 text-base font-semibold">{t('ai.hello', { name: firstName })}</p>
            <p className="mt-1 max-w-md text-sm text-gray-500">{role === 'student' ? t('ai.intro_student') : t('ai.intro_teacher')}</p>
            <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
              {suggestions.map((k) => (
                <button
                  key={k}
                  onClick={() => send(t(k))}
                  className="rounded-xl border px-3 py-2.5 text-left text-sm transition-colors hover:border-[var(--color-primary)]"
                  style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                >
                  {t(k)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {msgs.map((m, i) =>
            m.role === 'user' ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md px-3.5 py-2 text-sm text-white" style={{ background: 'var(--color-primary)' }}>
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={i} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white" style={{ background: 'linear-gradient(135deg, #7c3aed, var(--color-primary))' }}>
                  <Bot size={15} />
                </span>
                <div className="max-w-[85%] rounded-2xl rounded-tl-md border px-3.5 py-2.5 text-sm leading-relaxed" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
                  {m.content ? <Rich text={m.content} /> : <span className="inline-flex gap-1 py-1"><Dot d={0} /><Dot d={150} /><Dot d={300} /></span>}
                </div>
              </div>
            ),
          )}
        </div>
        {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="mb-3 flex items-end gap-2 rounded-2xl border p-2"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, 3000))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send(input)
            }
          }}
          rows={1}
          disabled={!configured}
          placeholder={t('ai.placeholder')}
          className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none"
        />
        {busy ? (
          <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-10 w-10 items-center justify-center rounded-xl border" style={{ borderColor: 'var(--color-border)' }} aria-label={t('ai.stop')}>
            <Square size={16} />
          </button>
        ) : (
          <button type="submit" disabled={!input.trim() || !configured} className="flex h-10 w-10 items-center justify-center rounded-xl text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={t('ai.send')}>
            <Send size={16} />
          </button>
        )}
      </form>
      <p className="mb-3 text-center text-[11px] text-gray-400">{t('ai.disclaimer')}</p>
    </div>
  )
}

function Dot({ d }: { d: number }) {
  return <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: `${d}ms` }} />
}
