'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bot, Send, Square, RotateCcw, MessageSquare, BookOpen, AlertTriangle, Clock, TrendingDown, CalendarDays, ClipboardCheck, CheckCircle2 } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { aiFail } from '@/lib/aiErrors'
import { fmtDM, fmtHM } from '@/lib/i18n/units'
import type { Key } from '@/lib/i18n/dict'
import Rich from './Rich'
import OfflineRobot from '@/components/OfflineRobot'
import AiLesson from './AiLesson'
import AiAssign from './AiAssign'
import AiProgress from './AiProgress'
import type { AiPageData } from './page'
import { Users, LineChart } from 'lucide-react'

type Msg = { role: 'user' | 'assistant'; content: string }
type HwItem = { id: string; title: string; subject: string; due_at: string }
type Brief = {
  role: string
  soon: HwItem[]
  overdue: HwItem[]
  weak: { subject: string; avg: number }[]
  tomorrow: { start: string; subject: string }[]
  toGrade: number
  subjects: string[]
}
// история чата во вкладке — своя у каждого пользователя (на общем компьютере не увидишь чужую)
const storeKey = (uid: string) => `ai-chat-v2:${uid}`
const grad = 'linear-gradient(135deg, var(--color-primary), #8E0C22)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

function BotIcon({ size = 28 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full text-white" style={{ width: size, height: size, background: grad }}>
      <Bot size={Math.round(size * 0.55)} />
    </span>
  )
}

type Tab = 'chat' | 'lesson' | 'assign' | 'progress'

export default function AiChat({
  configured,
  role,
  firstName,
  data,
  openAssignment,
  initialTab,
  userId,
}: {
  userId: string
  configured: boolean
  role: string
  firstName: string
  data: AiPageData
  openAssignment: string | null
  initialTab: Tab | null
}) {
  const { t } = useI18n()
  const [tab, setTab] = useState<Tab>(initialTab ?? (role === 'parent' ? 'progress' : 'chat'))
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [brief, setBrief] = useState<Brief | null>(null)
  const [preset, setPreset] = useState<{ subject: string; n: number } | null>(null)
  const [netOk, setNetOk] = useState(true) // есть ли у сервера выход к Gemini
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const loaded = useRef(false)

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey(userId))
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setMsgs(JSON.parse(raw))
    } catch {}
    loaded.current = true
    if (role === 'parent') return
    // ИИ работает только с интернетом — проверяем сразу и затем раз в 20 секунд
    const status = () =>
      fetch('/api/ai/status', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setNetOk(!j.configured || j.online))
        .catch(() => {})
    void status()
    const iv = setInterval(status, 20000)
    fetch('/api/ai/brief')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setBrief(j))
      .catch(() => {})
    return () => clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- загрузка один раз при открытии; пользователь на странице не меняется
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try {
      sessionStorage.setItem(storeKey(userId), JSON.stringify(msgs.slice(-30)))
    } catch {}
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs, userId])

  const suggestions: Key[] =
    role === 'student' ? ['ai.s_weak', 'ai.s_deadlines', 'ai.s_tomorrow', 'ai.s_explain'] : ['ai.s_t_explain', 'ai.s_t_task', 'ai.s_t_plan']

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    setTab('chat')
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
        throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : aiFail(j.reason, t))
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

  function startLesson(subject: string) {
    setPreset({ subject, n: Date.now() })
    setTab('lesson')
  }

  function askFromLesson(prefix: string) {
    setTab('chat')
    setInput(prefix)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  function reset() {
    abortRef.current?.abort()
    setMsgs([])
    setError(null)
  }

  // ---------- приветствие: учитель сам подсказывает ----------
  function renderGreeting() {
    const b = brief
    const items: React.ReactNode[] = []
    if (b) {
      for (const h of b.overdue.slice(0, 2))
        items.push(
          <Row key={'o' + h.id} icon={<AlertTriangle size={16} />} tone="#dc2626"
            actions={<><Chip onClick={() => send(t('ai.p_hw', { title: h.title, subject: h.subject }))}>{t('ai.b_help')}</Chip><Link href={`/homework/${h.id}`} className="rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}>{t('ai.b_open')}</Link></>}>
            {t('ai.b_overdue', { title: h.title, subject: h.subject })}
          </Row>,
        )
      for (const h of b.soon.slice(0, 2))
        items.push(
          <Row key={'s' + h.id} icon={<Clock size={16} />} tone="#d97706"
            actions={<><Chip onClick={() => send(t('ai.p_hw', { title: h.title, subject: h.subject }))}>{t('ai.b_help')}</Chip><Link href={`/homework/${h.id}`} className="rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}>{t('ai.b_open')}</Link></>}>
            {t('ai.b_soon', { title: h.title, subject: h.subject, date: fmtDM(h.due_at), time: fmtHM(h.due_at) })}
          </Row>,
        )
      for (const w of b.weak)
        items.push(
          <Row key={'w' + w.subject} icon={<TrendingDown size={16} />} tone="var(--color-primary)"
            actions={<><Chip onClick={() => startLesson(w.subject)}>{t('ai.b_lesson', { subject: w.subject })}</Chip><Chip onClick={() => send(t('ai.p_weak', { subject: w.subject, avg: w.avg }))}>{t('ai.b_why')}</Chip></>}>
            {t('ai.b_weak', { subject: w.subject, avg: w.avg })}
          </Row>,
        )
      if (b.tomorrow.length)
        items.push(
          <Row key="tmr" icon={<CalendarDays size={16} />} tone="#2563eb" actions={<Chip onClick={() => send(t('ai.p_tomorrow'))}>{t('ai.b_prepare')}</Chip>}>
            {t('ai.b_tomorrow', { n: b.tomorrow.length, time: b.tomorrow[0].start, subject: b.tomorrow[0].subject })}
          </Row>,
        )
      if (b.toGrade > 0)
        items.push(
          <Row key="tg" icon={<ClipboardCheck size={16} />} tone="#d97706"
            actions={<Link href="/homework" className="rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}>{t('ai.b_open')}</Link>}>
            {t('ai.b_to_grade', { n: b.toGrade })}
          </Row>,
        )
      if (!items.length && b.role === 'student')
        items.push(<Row key="ok" icon={<CheckCircle2 size={16} />} tone="#16a34a">{t('ai.b_all_good')}</Row>)
    }
    return (
      <div className="ai-in flex items-start gap-2 pt-2">
        <span className="ai-float"><BotIcon /></span>
        <div className="max-w-[92%] flex-1 rounded-2xl rounded-tl-md border px-4 py-3" style={surface}>
          <p className="font-semibold">{firstName ? t('ai.hello', { name: firstName }) : t('ai.hello_noname')}</p>
          <p className="mb-1 text-sm text-gray-500">{items.length ? t('ai.b_noticed') : role === 'student' ? t('ai.intro_student') : t('ai.intro_teacher')}</p>
          {!brief && <p className="py-1 text-xs text-gray-400">{t('ai.b_loading')}</p>}
          {items}
          <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>
            <p className="mb-2 text-xs text-gray-500">{t('ai.b_or')}</p>
            <div className="flex flex-wrap gap-1.5">
              <Chip onClick={() => setTab('lesson')}>
                <span className="inline-flex items-center gap-1"><BookOpen size={12} /> {t('ai.l_title')}</span>
              </Chip>
              {suggestions.map((k) => (
                <button key={k} onClick={() => send(t(k))} className="rounded-full border px-3 py-1 text-xs transition-colors hover:border-[var(--color-primary)]" style={{ borderColor: 'var(--color-border)' }}>
                  {t(k)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const subjects = brief?.subjects ?? []

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-3xl flex-col px-3 sm:px-6 lg:h-dvh">
      <header className="flex items-center gap-3 pb-2 pt-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: grad }}>
          <Bot size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('ai.title')}</h1>
          <p className="truncate text-xs text-gray-500">{t('ai.subtitle')}</p>
        </div>
        {tab === 'chat' && msgs.length > 0 && (
          <button onClick={reset} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs" style={{ borderColor: 'var(--color-border)' }}>
            <RotateCcw size={13} /> <span className="hidden sm:inline">{t('ai.new_chat')}</span>
          </button>
        )}
      </header>

      <div className="mb-1 flex gap-1 rounded-xl border p-1" style={surface}>
        {(role === 'parent'
          ? ([['progress', LineChart, t('ai.tab_progress')]] as const)
          : role === 'student'
            ? ([['chat', MessageSquare, t('ai.tab_chat')], ['lesson', BookOpen, t('ai.tab_lesson')]] as const)
            : ([['chat', MessageSquare, t('ai.tab_chat')], ['lesson', BookOpen, t('ai.tab_lesson')], ['assign', Users, t('ai.tab_assign')]] as const)
        ).map(([k, Icon, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-colors"
            style={tab === k ? { background: grad, color: '#fff' } : { color: 'inherit' }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto pb-4">
        {!configured && role !== 'parent' && <div className="mt-3 ai-warn ai-tone rounded-xl border px-4 py-3 text-sm">{t('ai.no_key')}</div>}

        {configured && !netOk && (tab === 'chat' || tab === 'lesson') && (
          <div className="ai-in mt-3 flex flex-col items-center rounded-2xl border px-4 py-5 text-center sm:flex-row sm:text-left" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
            <OfflineRobot size={tab === 'chat' && msgs.length === 0 ? 150 : 96} />
            <div className="sm:ml-4">
              <p className="font-semibold">{t('ai.off_title')}</p>
              <p className="mt-1 text-sm text-gray-500">{t('ai.off_text')}</p>
              <p className="mt-2 inline-flex items-center gap-2 text-xs text-gray-400">
                <span className="offline-dot h-2 w-2 rounded-full" style={{ background: 'var(--color-primary)' }} /> {t('ai.off_auto')}
              </p>
            </div>
          </div>
        )}
        {configured && tab === 'lesson' && (
          <AiLesson
            subjects={subjects}
            preset={preset}
            onAskChat={askFromLesson}
            assignments={role === 'student' ? data.assignments : []}
            history={data.history}
            openAssignment={role === 'student' ? openAssignment : null}
          />
        )}
        {tab === 'assign' && <AiAssign data={data} openAssignment={openAssignment} onAskChat={(text) => send(text)} />}
        {tab === 'progress' && <AiProgress data={data} />}

        {configured && tab === 'chat' && (
          <>
            {msgs.length === 0 && netOk && renderGreeting()}
            <div className="space-y-3 pt-2">
              {msgs.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="ai-in flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md px-3.5 py-2 text-sm text-white" style={{ background: 'var(--color-primary)' }}>
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="ai-in flex items-start gap-2">
                    <BotIcon />
                    <div className="max-w-[85%] rounded-2xl rounded-tl-md border px-3.5 py-2.5 text-sm leading-relaxed" style={surface}>
                      {m.content ? <div className={busy && i === msgs.length - 1 ? 'ai-caret' : ''}><Rich text={m.content} /></div> : <span className="inline-flex gap-1 py-1"><Dot d={0} /><Dot d={150} /><Dot d={300} /></span>}
                    </div>
                  </div>
                ),
              )}
            </div>
            {error && <p className="mt-3 ai-bad ai-tone rounded-md border px-3 py-2 text-sm">{error}</p>}
            <div ref={endRef} />
          </>
        )}
      </div>

      {tab === 'chat' && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
            className="mb-3 flex items-end gap-2 rounded-2xl border p-2"
            style={surface}
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, 3000))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send(input)
                }
              }}
              rows={1}
              disabled={!configured || !netOk}
              placeholder={t('ai.placeholder')}
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none"
            />
            {busy ? (
              <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-10 w-10 items-center justify-center rounded-xl border" style={{ borderColor: 'var(--color-border)' }} aria-label={t('ai.stop')}>
                <Square size={16} />
              </button>
            ) : (
              <button type="submit" disabled={!input.trim() || !configured || !netOk} className="flex h-10 w-10 items-center justify-center rounded-xl text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={t('ai.send')}>
                <Send size={16} />
              </button>
            )}
          </form>
          <p className="mb-3 text-center text-[11px] text-gray-400">{t('ai.disclaimer')}</p>
        </>
      )}
    </div>
  )
}

function Chip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:border-[var(--color-primary)]" style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 35%, transparent)', color: 'var(--color-primary)', background: 'var(--tint-red)' }}>
      {children}
    </button>
  )
}
function Row({ icon, tone, children, actions }: { icon: React.ReactNode; tone: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <span className="mt-0.5 shrink-0" style={{ color: tone }}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm">{children}</p>
        {actions && <div className="mt-1.5 flex flex-wrap gap-1.5">{actions}</div>}
      </div>
    </div>
  )
}


function Dot({ d }: { d: number }) {
  return <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: `${d}ms` }} />
}
