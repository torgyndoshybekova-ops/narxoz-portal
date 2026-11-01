'use client'

import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, X as XIcon, Loader2, ArrowRight, HelpCircle, Trophy, RotateCcw, MessageSquare, Lightbulb } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { aiFail } from '@/lib/aiErrors'
import Rich from './Rich'
import Confetti from './Confetti'

type Step = { title: string; explain: string; example: string; question: string; options: string[]; correct: number; why: string }
type Lesson = { subject: string; topic: string; plan: string[] }

const grad = 'linear-gradient(135deg, var(--color-primary), #8E0C22)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

export default function AiLesson({
  subjects,
  preset,
  onAskChat,
}: {
  subjects: string[]
  preset: { subject: string; n: number } | null
  onAskChat: (text: string) => void
}) {
  const { t } = useI18n()
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [index, setIndex] = useState(0)
  const [step, setStep] = useState<Step | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [mistakes, setMistakes] = useState<string[]>([])
  const [loading, setLoading] = useState<null | 'start' | 'next' | 'simpler'>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [burst, setBurst] = useState(0)
  const nextRef = useRef<Promise<Step> | null>(null)
  const topRef = useRef<HTMLDivElement>(null)

  async function call(body: object): Promise<Record<string, unknown>> {
    const res = await fetch('/api/ai/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : aiFail(j.reason, t) + (j.detail ? ` [${j.detail}]` : ''))
    return j
  }

  async function start(subj = subject, top = topic) {
    if (!subj.trim() && !top.trim()) return
    setError(null)
    setLoading('start')
    try {
      const j = await call({ action: 'start', subject: subj, topic: top })
      setLesson({ subject: subj, topic: String(j.topic), plan: j.plan as string[] })
      setStep(j.step as Step)
      setIndex(0)
      setPicked(null)
      setScore(0)
      setMistakes([])
      setDone(false)
      nextRef.current = null
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  // урок, запущенный из приветствия («Урок по …»)
  useEffect(() => {
    if (!preset) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSubject(preset.subject)
    void start(preset.subject, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n])

  useEffect(() => {
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [index, step, done])

  function fetchStep(i: number, simpler = false, extraMistakes: string[] = mistakes): Promise<Step> {
    if (!lesson) return Promise.reject(new Error('no lesson'))
    return call({ action: 'step', subject: lesson.subject, topic: lesson.topic, plan: lesson.plan, index: i, simpler, mistakes: extraMistakes }).then(
      (j) => j.step as Step,
    )
  }

  function pick(i: number) {
    if (picked !== null || !step || !lesson) return
    setPicked(i)
    const ok = i === step.correct
    const m = ok ? mistakes : [...mistakes, `${step.question} → ${step.options[i]}`]
    if (ok) {
      setScore((s) => s + 1)
      setBurst((b) => b + 1)
    }
    else setMistakes(m)
    // заранее готовим следующий шаг, пока студент читает пояснение
    if (index < lesson.plan.length - 1) {
      nextRef.current = fetchStep(index + 1, false, m)
      nextRef.current.catch(() => {})
    }
  }

  async function next() {
    if (!lesson) return
    if (index >= lesson.plan.length - 1) {
      setDone(true)
      if (score / lesson.plan.length >= 0.6) setTimeout(() => setBurst((b) => b + 1), 250)
      return
    }
    setError(null)
    setLoading('next')
    try {
      const s = await (nextRef.current ?? fetchStep(index + 1))
      nextRef.current = null
      setStep(s)
      setIndex(index + 1)
      setPicked(null)
    } catch (e) {
      nextRef.current = null
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  async function simpler() {
    setError(null)
    setLoading('simpler')
    try {
      const s = await fetchStep(index, true)
      nextRef.current = null
      setStep(s)
      setPicked(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  function reset() {
    setLesson(null)
    setStep(null)
    setDone(false)
    setTopic('')
    setError(null)
  }

  const errorBox = error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>

  // ---------- выбор темы ----------
  if (!lesson) {
    return (
      <div className="pb-6 pt-4">
        <div className="rounded-2xl border p-5" style={surface}>
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: grad }}>
              <BookOpen size={20} />
            </span>
            <div>
              <p className="font-semibold">{t('ai.l_title')}</p>
              <p className="text-xs text-gray-500">{t('ai.l_desc')}</p>
            </div>
          </div>
          {subjects.length > 0 && (
            <>
              <p className="mb-2 text-xs font-medium text-gray-500">{t('ai.l_subject')}</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSubject(s === subject ? '' : s)}
                    className="rounded-full border px-3 py-1.5 text-sm transition-colors"
                    style={{
                      borderColor: s === subject ? 'var(--color-primary)' : 'var(--color-border)',
                      background: s === subject ? 'var(--tint-red)' : 'transparent',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="mb-2 text-xs font-medium text-gray-500">{t('ai.l_topic')}</p>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value.slice(0, 200))}
            onKeyDown={(e) => e.key === 'Enter' && start()}
            placeholder={t('ai.l_topic_ph')}
            className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[var(--color-primary)]"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}
          />
          <p className="mt-1.5 text-[11px] text-gray-400">{t('ai.l_topic_hint')}</p>
          <button
            onClick={() => start()}
            disabled={loading !== null || (!subject && !topic.trim())}
            className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: grad }}
          >
            {loading === 'start' ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
            {loading === 'start' ? t('ai.l_preparing') : t('ai.l_start')}
          </button>
          {errorBox}
        </div>
        {loading === 'start' && <Skeleton label={t('ai.l_preparing')} />}
      </div>
    )
  }

  const total = lesson.plan.length

  // ---------- итог ----------
  if (done) {
    const pct = score / total
    return (
      <div ref={topRef} className="pb-6 pt-4">
        <Confetti burst={burst} count={40} />
        <div className="ai-in rounded-2xl border p-6 text-center" style={surface}>
          <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white ai-trophy" style={{ background: grad }}>
            <span className="ai-ring" />
            <Trophy size={30} />
          </span>
          <p className="mt-3 text-sm text-gray-500">{lesson.topic}</p>
          <p className="mt-1 text-2xl font-bold">{t('ai.l_score', { score, total })}</p>
          <p className="mt-1 text-sm">{pct === 1 ? t('ai.l_r_perfect') : pct >= 0.6 ? t('ai.l_r_good') : t('ai.l_r_again')}</p>
          <div className="mt-2 flex justify-center gap-1">
            {lesson.plan.map((_, i) => (
              <span key={i} className="ai-in h-2 w-6 rounded-full" style={{ background: i < score ? '#22c55e' : 'var(--color-border)', animationDelay: `${0.4 + i * 0.12}s` }} />
            ))}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button onClick={reset} className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white" style={{ background: grad }}>
              <RotateCcw size={15} /> {t('ai.l_another')}
            </button>
            <button
              onClick={() => onAskChat(t('ai.l_ask_prefix', { topic: lesson.topic }))}
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <MessageSquare size={15} /> {t('ai.l_to_chat')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ---------- шаг ----------
  return (
    <div ref={topRef} className="pb-6 pt-2">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-gray-500">{lesson.subject || t('ai.l_title')}</p>
          <p className="truncate font-semibold">{lesson.topic}</p>
        </div>
        <button onClick={reset} className="shrink-0 text-xs text-gray-500 underline">
          {t('ai.l_exit')}
        </button>
      </div>

      <Confetti burst={burst} />
      <div className="ai-bar mb-4 flex gap-1.5">
        {lesson.plan.map((p, i) => (
          <div key={i} className="flex-1" title={p}>
            <div className="h-1.5 rounded-full transition-colors" style={{ background: i < index || (i === index && picked !== null) ? 'var(--color-primary)' : i === index ? 'color-mix(in srgb, var(--color-primary) 35%, transparent)' : 'var(--color-border)' }} />
          </div>
        ))}
      </div>

      {loading === 'next' || loading === 'simpler' ? (
        <Skeleton label={loading === 'simpler' ? t('ai.l_simplifying') : t('ai.l_next_loading')} />
      ) : step && (
        <div key={`${index}-${step.question}`} className="space-y-3">
          <div className="ai-in rounded-2xl border p-4 text-sm leading-relaxed" style={surface}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
              {t('ai.l_step', { n: index + 1, total })} · {step.title}
            </p>
            <Rich text={step.explain} />
          </div>

          {step.example && (
            <div className="ai-in ai-in-1 rounded-2xl border p-4 text-sm" style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 25%, transparent)', background: 'var(--tint-red)' }}>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--color-primary)' }}>
                <Lightbulb size={14} /> {t('ai.l_example')}
              </p>
              <Rich text={step.example} />
            </div>
          )}

          <div className="ai-in ai-in-2 rounded-2xl border p-4" style={surface}>
            <p className="mb-3 text-sm font-semibold">{step.question}</p>
            <div className="space-y-2">
              {step.options.map((o, i) => {
                const isRight = picked !== null && i === step.correct
                const isWrong = picked === i && i !== step.correct
                const tone = isRight ? 'ai-ok ai-tone' : isWrong ? 'ai-bad ai-tone' : ''
                const anim = isRight && picked === i ? 'ai-pop' : isRight ? 'ai-pop' : isWrong ? 'ai-shake' : ''
                return (
                  <button
                    key={i}
                    onClick={() => pick(i)}
                    disabled={picked !== null}
                    className={`ai-option ai-in flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm enabled:hover:border-[var(--color-primary)] ${tone} ${anim}`}
                    style={{
                      borderColor: 'var(--color-border)',
                      opacity: picked !== null && !isRight && !isWrong ? 0.45 : 1,
                      animationDelay: anim ? undefined : `${0.3 + i * 0.07}s`,
                    }}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${isRight || isWrong ? (isRight ? 'ai-ok ai-tone-dot' : 'ai-bad ai-tone-dot') : ''}`}
                      style={{ borderColor: 'var(--color-border)' }}
                    >
                      {isRight ? <Check size={14} /> : isWrong ? <XIcon size={14} /> : 'ABCD'[i]}
                    </span>
                    <span className="font-medium">{o}</span>
                  </button>
                )
              })}
            </div>

            {picked !== null && (
              <div className={`ai-in mt-3 rounded-xl border px-3 py-2.5 text-sm ai-tone ${picked === step.correct ? 'ai-ok' : 'ai-warn'}`}>
                <p className="ai-tone-title font-semibold">{picked === step.correct ? `🎉 ${t('ai.l_right')}` : `💡 ${t('ai.l_wrong')}`}</p>
                <p className="mt-0.5">{step.why}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {picked === null ? (
              <button
                onClick={simpler}
                disabled={loading !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
                style={{ borderColor: 'var(--color-border)' }}
              >
                {false ? <Loader2 size={15} className="animate-spin" /> : <HelpCircle size={15} />}
                {t('ai.l_simpler')}
              </button>
            ) : (
              <button
                onClick={next}
                disabled={loading !== null}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                style={{ background: grad }}
              >
                {false ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
                {index >= total - 1 ? t('ai.l_finish') : t('ai.l_next')}
              </button>
            )}
            <span className="ml-auto text-xs text-gray-500">
              {t('ai.l_score_live', { score: '' })}
              <span key={score} className="ai-bump font-semibold" style={{ color: 'var(--color-primary)' }}>{score}</span>
            </span>
          </div>
          {errorBox}
        </div>
      )}
    </div>
  )
}

function Skeleton({ label }: { label: string }) {
  return (
    <div className="ai-in mt-4 space-y-3 rounded-2xl border p-4" style={surface}>
      <p className="flex items-center gap-2 text-xs text-gray-500">
        <Loader2 size={14} className="animate-spin" style={{ color: 'var(--color-primary)' }} /> {label}
      </p>
      <div className="ai-skel h-4 w-2/5" />
      <div className="ai-skel h-3 w-full" />
      <div className="ai-skel h-3 w-11/12" />
      <div className="ai-skel h-3 w-4/5" />
      <div className="grid gap-2 pt-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="ai-skel h-10 w-full" style={{ animationDelay: `${i * 0.1}s` }} />)}
      </div>
    </div>
  )
}
