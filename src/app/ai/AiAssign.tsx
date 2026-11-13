'use client'
import { notifyError } from '@/lib/notify'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Send, Loader2, Trash2, ChevronDown, Users, Sparkles, Eye, X as XIcon, AlertTriangle } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { fmtDM } from '@/lib/i18n/units'
import { almatyToday } from '@/lib/dates'
import type { PublicLesson } from '@/lib/aiLessons'
import type { AiPageData, StudentResult } from './page'
import { StatusChip } from './AiLesson'
import LessonReview from './LessonReview'

const grad = 'linear-gradient(135deg, var(--color-primary), #8E0C22)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const field = 'w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[var(--color-primary)]'
const fieldStyle = { borderColor: 'var(--color-border)', background: 'var(--color-bg)' }

// Частые ошибки группы: какие вопросы чаще всего решали неверно.
function topMistakes(rows: StudentResult[]) {
  const count = new Map<string, number>()
  for (const r of rows)
    for (const m of r.mistakes) {
      const q = m.split(' → ')[0]
      count.set(q, (count.get(q) ?? 0) + 1)
    }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
}

export default function AiAssign({ data, openAssignment, onAskChat }: { data: AiPageData; openAssignment: string | null; onAskChat: (text: string) => void }) {
  const { t } = useI18n()
  const router = useRouter()
  const [groupId, setGroupId] = useState(data.teach[0]?.group_id ?? '')
  const group = data.teach.find((g) => g.group_id === groupId)
  const [subject, setSubject] = useState(group?.subjects[0] ?? '')
  const [topic, setTopic] = useState('')
  const [note, setNote] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<string | null>(openAssignment)
  const [viewing, setViewing] = useState<{ name: string; lesson: PublicLesson } | null>(null)
  const [viewBusy, setViewBusy] = useState<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSubject(group?.subjects[0] ?? '')
  }, [groupId, group?.subjects])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!groupId || !subject.trim() || !topic.trim()) return
    setBusy(true)
    setMsg(null)
    try {
      const res = await fetch('/api/ai/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ group_id: groupId, subject, topic, note, due_date: due || null }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error === 'past_date' ? t('ai.as_past') : dbMsg(j.message || t('ai.failed'), t))
      setTopic('')
      setNote('')
      setDue('')
      setMsg({ ok: true, text: t('ai.as_created', { group: group?.group_name ?? '' }) })
      setOpen(j.id)
      router.refresh()
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t('ai.as_del_confirm'))) return
    const res = await fetch(`/api/ai/assignments?id=${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) notifyError(t('fb.not_applied'))
    router.refresh()
  }

  async function view(r: StudentResult) {
    if (!r.lesson) return
    setViewBusy(r.id)
    try {
      const res = await fetch(`/api/ai/lesson?id=${r.lesson.id}`)
      const j = await res.json().catch(() => null)
      if (res.ok && j?.lesson) setViewing({ name: r.name, lesson: j.lesson })
      else notifyError(t('fb.error'))
    } catch {
      notifyError(t('fb.error'))
    } finally {
      setViewBusy(null)
    }
  }

  const stats = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(data.results).map(([id, rows]) => {
          const done = rows.filter((r) => r.lesson?.done)
          const avg = done.length ? done.reduce((s, r) => s + r.lesson!.score / r.lesson!.total, 0) / done.length : 0
          return [id, { total: rows.length, done: done.length, started: rows.filter((r) => r.lesson && !r.lesson.done).length, avg }]
        }),
      ),
    [data.results],
  )

  return (
    <div className="space-y-4 pb-6 pt-4">
      {data.teach.length > 0 ? (
        <form onSubmit={create} className="ai-in space-y-3 rounded-2xl border p-5" style={surface}>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: grad }}>
              <Users size={19} />
            </span>
            <div>
              <p className="font-semibold">{t('ai.as_new')}</p>
              <p className="text-xs text-gray-500">{t('ai.as_new_d')}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-gray-500">
              {t('ai.as_group')}
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={field + ' mt-1'} style={fieldStyle}>
                {data.teach.map((g) => <option key={g.group_id} value={g.group_id}>{g.group_name}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-500">
              {t('ai.l_subject')}
              {group && group.subjects.length > 0 ? (
                <select value={subject} onChange={(e) => setSubject(e.target.value)} className={field + ' mt-1'} style={fieldStyle}>
                  {group.subjects.map((s) => <option key={s}>{s}</option>)}
                </select>
              ) : (
                <input value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 100))} className={field + ' mt-1'} style={fieldStyle} />
              )}
            </label>
          </div>
          <label className="block text-xs font-medium text-gray-500">
            {t('ai.as_topic')}
            <input value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 200))} placeholder={t('ai.l_topic_ph')} className={field + ' mt-1'} style={fieldStyle} required />
          </label>
          <label className="block text-xs font-medium text-gray-500">
            {t('ai.as_note')}
            <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={2} placeholder={t('ai.as_note_ph')} className={field + ' mt-1 resize-none'} style={fieldStyle} />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-gray-500">
              {t('ai.as_due_label')}
              <input type="date" value={due} min={almatyToday()} onChange={(e) => setDue(e.target.value)} className={field + ' mt-1 !w-auto'} style={fieldStyle} />
            </label>
            <button disabled={busy || !topic.trim() || !subject.trim()} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50" style={{ background: grad }}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {t('ai.as_send')}
            </button>
          </div>
          {msg && <p className={`ai-in ai-tone rounded-lg border px-3 py-2 text-sm ${msg.ok ? 'ai-ok' : 'ai-bad'}`}>{msg.text}</p>}
        </form>
      ) : (
        <p className="rounded-xl border px-4 py-3 text-sm text-gray-500" style={surface}>{t('ai.as_no_groups')}</p>
      )}

      {data.assignments.length === 0 && <p className="px-1 text-sm text-gray-500">{t('ai.as_none')}</p>}

      {data.assignments.map((a, i) => {
        const st = stats[a.id] ?? { total: 0, done: 0, started: 0, avg: 0 }
        const rows = data.results[a.id] ?? []
        const isOpen = open === a.id
        const mistakes = topMistakes(rows)
        return (
          <section key={a.id} className="ai-in rounded-2xl border" style={{ ...surface, animationDelay: `${i * 0.05}s` }}>
            <button onClick={() => setOpen(isOpen ? null : a.id)} className="flex w-full items-center gap-3 p-4 text-left">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{a.topic}</p>
                <p className="truncate text-xs text-gray-500">
                  {a.group_name} · {a.subject}
                  {a.due_at && ` · ${t('ai.as_due', { date: fmtDM(a.due_at) })}`}
                  {a.teacher_name && data.teach.length === 0 ? ` · ${a.teacher_name}` : ''}
                </p>
                <div className="mt-2 flex h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                  <div style={{ width: `${st.total ? (st.done / st.total) * 100 : 0}%`, background: '#22c55e', transition: 'width .6s ease' }} />
                  <div style={{ width: `${st.total ? (st.started / st.total) * 100 : 0}%`, background: '#f59e0b', transition: 'width .6s ease' }} />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold">{st.done}/{st.total}</p>
                <p className="text-[11px] text-gray-500">{st.done ? t('ai.as_avg', { p: Math.round(st.avg * 100) }) : t('ai.as_nobody')}</p>
              </div>
              <ChevronDown size={18} className="shrink-0 text-gray-400 transition-transform" style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
            </button>

            {isOpen && (
              <div className="ai-in border-t px-4 pb-4 pt-3" style={{ borderColor: 'var(--color-border)' }}>
                {a.note && <p className="mb-3 text-xs italic text-gray-500">«{a.note}»</p>}

                {mistakes.length > 0 && (
                  <div className="ai-warn ai-tone mb-3 rounded-xl border p-3 text-sm">
                    <p className="ai-tone-title mb-1.5 flex items-center gap-1.5 font-semibold">
                      <AlertTriangle size={14} /> {t('ai.as_mistakes')}
                    </p>
                    {mistakes.map(([q, n]) => (
                      <p key={q} className="text-xs">• {q} <span className="font-semibold">×{n}</span></p>
                    ))}
                    <button
                      onClick={() => onAskChat(t('ai.as_mistakes_prompt', { topic: a.topic, group: a.group_name, list: mistakes.map(([q, n]) => `${q} (${n})`).join('; ') }))}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                      style={{ background: grad }}
                    >
                      <Sparkles size={13} /> {t('ai.as_mistakes_ai')}
                    </button>
                  </div>
                )}

                <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                  {rows.map((r) => (
                    <div key={r.id} className="flex items-center gap-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
                      <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                      <StatusChip s={r.lesson} />
                      <button
                        onClick={() => view(r)}
                        disabled={!r.lesson || viewBusy !== null}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border disabled:opacity-30"
                        style={{ borderColor: 'var(--color-border)' }}
                        aria-label={t('ai.as_view')}
                      >
                        {viewBusy === r.id ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
                      </button>
                    </div>
                  ))}
                  {rows.length === 0 && <p className="py-2 text-xs text-gray-500">{t('ai.as_no_students')}</p>}
                </div>

                <button onClick={() => remove(a.id)} className="mt-3 inline-flex items-center gap-1.5 text-xs text-red-600 hover:underline">
                  <Trash2 size={13} /> {t('ai.as_delete')}
                </button>
              </div>
            )}
          </section>
        )
      })}

      {viewing && (
        <div className="app-modal fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setViewing(null)}>
          <div className="ai-in max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-2xl border p-4" style={surface} onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{viewing.name}</p>
                <p className="text-xs text-gray-500">{viewing.lesson.topic} · {t('ai.l_score', { score: viewing.lesson.score, total: viewing.lesson.plan.length })}</p>
              </div>
              <button onClick={() => setViewing(null)} className="rounded-lg p-1 hover:bg-black/5"><XIcon size={18} /></button>
            </div>
            <LessonReview lesson={viewing.lesson} />
          </div>
        </div>
      )}
    </div>
  )
}
