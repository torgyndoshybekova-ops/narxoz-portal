'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  BookOpen, Check, X as XIcon, Loader2, ArrowRight, HelpCircle, Trophy, RotateCcw, MessageSquare, Lightbulb,
  GraduationCap, History, PlayCircle, Eye, Clock, ChevronLeft,
} from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { aiFail } from '@/lib/aiErrors'
import { fmtDM } from '@/lib/i18n/units'
import type { Assignment, LessonSummary, PublicLesson } from '@/lib/aiLessons'
import Rich from './Rich'
import Confetti from './Confetti'
import LessonReview from './LessonReview'

const grad = 'linear-gradient(135deg, var(--color-primary), #8E0C22)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

type AssignmentRow = Assignment & { mine: LessonSummary | null }

const summaryOf = (l: PublicLesson): LessonSummary => ({
  id: l.id, assignment_id: l.assignment_id, subject: l.subject, topic: l.topic, current: l.current, score: l.score, done: l.done, updated_at: l.updated_at, total: l.plan.length,
})

export function StatusChip({ s }: { s: LessonSummary | null }) {
  const { t } = useI18n()
  if (!s) return <span className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: 'var(--tint-neutral, #eee)' }}>{t('ai.st_new')}</span>
  if (s.done)
    return (
      <span className={`ai-tone rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.score / s.total >= 0.6 ? 'ai-ok' : 'ai-warn'}`}>
        ✓ {s.score}/{s.total}
      </span>
    )
  return <span className="ai-warn ai-tone rounded-full border px-2 py-0.5 text-[11px] font-medium">{t('ai.st_progress', { n: s.current + 1, total: s.total })}</span>
}

export default function AiLesson({
  subjects,
  preset,
  onAskChat,
  assignments,
  history: initialHistory,
  openAssignment,
}: {
  subjects: string[]
  preset: { subject: string; n: number } | null
  onAskChat: (text: string) => void
  assignments: AssignmentRow[]
  history: LessonSummary[]
  openAssignment: string | null
}) {
  const { t } = useI18n()
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [lesson, setLesson] = useState<PublicLesson | null>(null)
  const [review, setReview] = useState(false)
  const [finished, setFinished] = useState(false)
  const [pending, setPending] = useState<number | null>(null)
  const [loading, setLoading] = useState<null | 'start' | 'next' | 'simpler' | 'open'>(null)
  const [error, setError] = useState<string | null>(null)
  const [burst, setBurst] = useState(0)
  const [history, setHistory] = useState<LessonSummary[]>(initialHistory)
  const [mine, setMine] = useState<Record<string, LessonSummary | null>>(() => Object.fromEntries(assignments.map((a) => [a.id, a.mine])))
  const nextRef = useRef<Promise<PublicLesson> | null>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const openedRef = useRef(false)
  const [now] = useState(() => Date.now())

  function remember(l: PublicLesson) {
    const s = summaryOf(l)
    setHistory((h) => [s, ...h.filter((x) => x.id !== s.id)])
    if (l.assignment_id) setMine((m) => ({ ...m, [l.assignment_id!]: s }))
  }

  async function call(body: object): Promise<{ lesson: PublicLesson; correct?: boolean }> {
    const res = await fetch('/api/ai/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : aiFail(j.reason, t) + (j.detail ? ` [${j.detail}]` : ''))
    return j
  }

  function show(l: PublicLesson) {
    nextRef.current = null
    setLesson(l)
    setPending(null)
    setFinished(l.done)
    setReview(false)
    remember(l)
  }

  async function start(subj: string, top: string, assignmentId: string | null = null) {
    if (!assignmentId && !subj.trim() && !top.trim()) return
    setError(null)
    setLoading('start')
    try {
      show((await call({ action: 'start', subject: subj, topic: top, assignment_id: assignmentId })).lesson)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  async function open(id: string) {
    setError(null)
    setLoading('open')
    try {
      const res = await fetch(`/api/ai/lesson?id=${id}`)
      const j = await res.json()
      if (!res.ok) throw new Error(t('ai.failed'))
      show(j.lesson)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  function openAssignmentRow(a: AssignmentRow) {
    const m = mine[a.id]
    if (m) void open(m.id)
    else void start(a.subject, a.topic, a.id)
  }

  // урок из приветствия («Урок по …»)
  useEffect(() => {
    if (!preset) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSubject(preset.subject)
    void start(preset.subject, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n])

  // переход из уведомления: /ai?a=<задание>
  useEffect(() => {
    if (openedRef.current || !openAssignment) return
    openedRef.current = true
    const a = assignments.find((x) => x.id === openAssignment)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (a) openAssignmentRow(a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAssignment])

  const step = lesson ? lesson.steps[Math.min(lesson.current, lesson.steps.length - 1)] : null
  const picked = step ? (step.picked ?? pending) : null
  const answered = !!step && step.picked !== null && step.correct !== undefined
  const stepNo = lesson?.current ?? -1

  useEffect(() => {
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [lesson?.id, stepNo, finished, review])

  async function pick(i: number) {
    if (!lesson || !step || step.picked !== null || pending !== null) return
    setPending(i)
    setError(null)
    try {
      const j = await call({ action: 'answer', id: lesson.id, choice: i })
      setLesson(j.lesson)
      remember(j.lesson)
      if (j.correct) setBurst((b) => b + 1)
      // пока студент читает пояснение, сервер готовит следующий шаг
      if (!j.lesson.done) {
        nextRef.current = call({ action: 'next', id: lesson.id }).then((r) => r.lesson)
        nextRef.current.catch(() => {})
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(null)
    }
  }

  async function next() {
    if (!lesson) return
    if (lesson.done) {
      setFinished(true)
      if (lesson.score / lesson.plan.length >= 0.6) setTimeout(() => setBurst((b) => b + 1), 250)
      return
    }
    setError(null)
    setLoading('next')
    try {
      const l = await (nextRef.current ?? call({ action: 'next', id: lesson.id }).then((r) => r.lesson))
      show(l)
    } catch (e) {
      nextRef.current = null
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  async function simpler() {
    if (!lesson) return
    setError(null)
    setLoading('simpler')
    try {
      show((await call({ action: 'simpler', id: lesson.id })).lesson)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  function exit() {
    setLesson(null)
    setFinished(false)
    setReview(false)
    setError(null)
    nextRef.current = null
  }

  const errorBox = error && <p className="ai-in mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  const assignmentOf = (l: PublicLesson) => assignments.find((a) => a.id === l.assignment_id) ?? null

  // ================= главный экран урока =================
  if (!lesson) {
    const ownHistory = history.filter((h) => !h.assignment_id || !assignments.some((a) => a.id === h.assignment_id))
    return (
      <div className="space-y-4 pb-6 pt-4">
        {assignments.length > 0 && (
          <section className="ai-in rounded-2xl border p-4" style={surface}>
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <GraduationCap size={17} style={{ color: 'var(--color-primary)' }} /> {t('ai.as_from_teachers')}
            </p>
            <div className="space-y-2">
              {assignments.map((a, i) => {
                const m = mine[a.id]
                const overdue = !!a.due_at && !m?.done && new Date(a.due_at).getTime() < now
                return (
                  <div key={a.id} className="ai-in flex items-center gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: overdue ? '#ef4444' : 'var(--color-border)', animationDelay: `${i * 0.05}s` }}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.topic}</p>
                      <p className="truncate text-xs text-gray-500">
                        {a.subject} · {a.teacher_name}
                        {a.due_at && <span className={overdue ? 'font-semibold text-red-600' : ''}> · {t('ai.as_due', { date: fmtDM(a.due_at) })}</span>}
                      </p>
                      {a.note && <p className="mt-0.5 line-clamp-2 text-xs italic text-gray-500">«{a.note}»</p>}
                    </div>
                    <StatusChip s={m} />
                    <button
                      onClick={() => openAssignmentRow(a)}
                      disabled={loading !== null}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      style={{ background: grad }}
                    >
                      {m?.done ? <Eye size={13} /> : <PlayCircle size={13} />}
                      {m?.done ? t('ai.as_view') : m ? t('ai.as_continue') : t('ai.as_start')}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        <section className="ai-in ai-in-1 rounded-2xl border p-5" style={surface}>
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
                    style={{ borderColor: s === subject ? 'var(--color-primary)' : 'var(--color-border)', background: s === subject ? 'var(--tint-red)' : 'transparent' }}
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
            onKeyDown={(e) => e.key === 'Enter' && start(subject, topic)}
            placeholder={t('ai.l_topic_ph')}
            className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[var(--color-primary)]"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}
          />
          <p className="mt-1.5 text-[11px] text-gray-400">{t('ai.l_topic_hint')}</p>
          <button
            onClick={() => start(subject, topic)}
            disabled={loading !== null || (!subject && !topic.trim())}
            className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: grad }}
          >
            {loading === 'start' ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
            {loading === 'start' ? t('ai.l_preparing') : t('ai.l_start')}
          </button>
          {errorBox}
        </section>

        {(loading === 'start' || loading === 'open') && <Skeleton label={loading === 'open' ? t('ai.l_opening') : t('ai.l_preparing')} />}

        {ownHistory.length > 0 && (
          <section className="ai-in ai-in-2 rounded-2xl border p-4" style={surface}>
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <History size={16} style={{ color: 'var(--color-primary)' }} /> {t('ai.h_title')}
            </p>
            <div className="space-y-1.5">
              {ownHistory.slice(0, 12).map((h) => (
                <button
                  key={h.id}
                  onClick={() => open(h.id)}
                  disabled={loading !== null}
                  className="ai-option flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left enabled:hover:border-[var(--color-primary)]"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{h.topic}</p>
                    <p className="truncate text-xs text-gray-500">{[h.subject, fmtDM(h.updated_at)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <StatusChip s={h} />
                  {h.done ? <Eye size={15} className="shrink-0 text-gray-400" /> : <PlayCircle size={15} className="shrink-0" style={{ color: 'var(--color-primary)' }} />}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    )
  }

  const total = lesson.plan.length
  const asg = assignmentOf(lesson)
  const header = (
    <div className="mb-3 flex items-center justify-between gap-3">
      <button onClick={exit} className="inline-flex shrink-0 items-center gap-1 text-xs text-gray-500 hover:underline">
        <ChevronLeft size={14} /> {t('ai.l_exit')}
      </button>
      <div className="min-w-0 text-right">
        <p className="truncate text-xs text-gray-500">{[lesson.subject, asg ? t('ai.as_by', { name: asg.teacher_name }) : ''].filter(Boolean).join(' · ')}</p>
        <p className="truncate font-semibold">{lesson.topic}</p>
      </div>
    </div>
  )

  // ================= итог и разбор =================
  if (finished) {
    const pct = lesson.score / total
    return (
      <div ref={topRef} className="pb-6 pt-2">
        <Confetti burst={burst} count={40} />
        {header}
        <div className="ai-in rounded-2xl border p-6 text-center" style={surface}>
          <span className="ai-trophy relative mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white" style={{ background: grad }}>
            <span className="ai-ring" />
            <Trophy size={30} />
          </span>
          <p className="mt-3 text-2xl font-bold">{t('ai.l_score', { score: lesson.score, total })}</p>
          <p className="mt-1 text-sm">{pct === 1 ? t('ai.l_r_perfect') : pct >= 0.6 ? t('ai.l_r_good') : t('ai.l_r_again')}</p>
          <div className="mt-2 flex justify-center gap-1">
            {lesson.steps.map((s, i) => (
              <span key={i} className="ai-in h-2 w-6 rounded-full" style={{ background: s.picked !== null && s.picked === s.correct ? '#22c55e' : '#ef4444', animationDelay: `${0.4 + i * 0.12}s` }} />
            ))}
          </div>
          {asg && <p className="mt-3 text-xs text-gray-500">{t('ai.as_sent', { name: asg.teacher_name })}</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button onClick={() => setReview((r) => !r)} className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
              <Eye size={15} /> {review ? t('ai.r_hide') : t('ai.r_show')}
            </button>
            <button onClick={exit} className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white" style={{ background: grad }}>
              <RotateCcw size={15} /> {t('ai.l_another')}
            </button>
            <button
              onClick={() => onAskChat(t('ai.l_ask_prefix', { topic: lesson.topic }))}
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <MessageSquare size={15} /> {t('ai.l_to_chat')}
            </button>
            {asg && (
              <Link href={`/messages/dm/${asg.teacher_id}`} className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
                <GraduationCap size={15} /> {t('ai.as_ask_teacher')}
              </Link>
            )}
          </div>
        </div>
        {review && <div className="mt-3"><LessonReview lesson={lesson} /></div>}
      </div>
    )
  }

  // ================= шаг =================
  return (
    <div ref={topRef} className="pb-6 pt-2">
      <Confetti burst={burst} />
      {header}

      <div className="ai-bar mb-4 flex gap-1.5">
        {lesson.plan.map((p, i) => {
          const s = lesson.steps[i]
          const bg = s?.picked !== null && s?.correct !== undefined ? (s.picked === s.correct ? '#22c55e' : '#ef4444') : i === lesson.current ? 'color-mix(in srgb, var(--color-primary) 45%, transparent)' : 'var(--color-border)'
          return (
            <div key={i} className="flex-1" title={p}>
              <div className="h-1.5 rounded-full" style={{ background: bg }} />
            </div>
          )
        })}
      </div>

      {loading === 'next' || loading === 'simpler' ? (
        <Skeleton label={loading === 'simpler' ? t('ai.l_simplifying') : t('ai.l_next_loading')} />
      ) : (
        step && (
          <div key={`${lesson.current}-${step.question}`} className="space-y-3">
            <div className="ai-in rounded-2xl border p-4 text-sm leading-relaxed" style={surface}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
                {t('ai.l_step', { n: lesson.current + 1, total })} · {step.title}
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
                  const isRight = answered && i === step.correct
                  const isWrong = answered && picked === i && i !== step.correct
                  const waiting = pending === i
                  const tone = isRight ? 'ai-ok ai-tone' : isWrong ? 'ai-bad ai-tone' : ''
                  const anim = isRight ? 'ai-pop' : isWrong ? 'ai-shake' : ''
                  return (
                    <button
                      key={i}
                      onClick={() => pick(i)}
                      disabled={picked !== null}
                      className={`ai-option ai-in flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm enabled:hover:border-[var(--color-primary)] ${tone} ${anim}`}
                      style={{
                        borderColor: waiting ? 'var(--color-primary)' : 'var(--color-border)',
                        opacity: answered && !isRight && !isWrong ? 0.45 : 1,
                        animationDelay: anim ? undefined : `${0.3 + i * 0.07}s`,
                      }}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${isRight ? 'ai-ok ai-tone-dot' : isWrong ? 'ai-bad ai-tone-dot' : ''}`}
                        style={{ borderColor: 'var(--color-border)' }}
                      >
                        {waiting ? <Loader2 size={13} className="animate-spin" /> : isRight ? <Check size={14} /> : isWrong ? <XIcon size={14} /> : 'ABCD'[i]}
                      </span>
                      <span className="font-medium">{o}</span>
                    </button>
                  )
                })}
              </div>

              {answered && (
                <div className={`ai-in ai-tone mt-3 rounded-xl border px-3 py-2.5 text-sm ${picked === step.correct ? 'ai-ok' : 'ai-warn'}`}>
                  <p className="ai-tone-title font-semibold">{picked === step.correct ? `🎉 ${t('ai.l_right')}` : `💡 ${t('ai.l_wrong')}`}</p>
                  <p className="mt-0.5">{step.why}</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!answered ? (
                <button
                  onClick={simpler}
                  disabled={loading !== null || pending !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <HelpCircle size={15} /> {t('ai.l_simpler')}
                </button>
              ) : (
                <button onClick={next} disabled={loading !== null} className="ai-in inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: grad }}>
                  <ArrowRight size={15} />
                  {lesson.done ? t('ai.l_finish') : t('ai.l_next')}
                </button>
              )}
              {asg && (
                <Link href={`/messages/dm/${asg.teacher_id}`} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                  <GraduationCap size={15} /> {t('ai.as_ask_teacher')}
                </Link>
              )}
              <span className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500">
                <Clock size={12} /> {t('ai.l_saved')} · {t('ai.l_score_live', { score: '' })}
                <span key={lesson.score} className="ai-bump font-semibold" style={{ color: 'var(--color-primary)' }}>{lesson.score}</span>
              </span>
            </div>
            {errorBox}
          </div>
        )
      )}
    </div>
  )
}

export function Skeleton({ label }: { label: string }) {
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
