'use client'

import { useEffect, useRef, useState } from 'react'
import { useCountUp } from '@/components/Motion'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { cardStyle } from '@/components/adminStyles'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import { almatyToday } from '@/lib/dates'
import type { Key } from '@/lib/i18n/dict'
import { Plus, Trash2, Pencil, Printer, X, MessageSquareText, BookOpen, MapPin, MessagesSquare, Award, Lock } from 'lucide-react'

// Клиентские части страницы практики. Каждая запись идёт в базу напрямую — ошибки прав/дат
// возвращают триггеры, мы только показываем их понятным текстом.

export type Session = { id: string; practice_id: string; on_date: string; start_time: string | null; kind: string; topic: string; place: string | null; note: string | null }
export type Entry = { id: string; on_date: string; session_id: string | null; content: string; hours: number | null; supervisor_note: string | null; noted_at: string | null }
export type Result = { practice_id: string; student_id: string; passed: boolean; score: number | null; comment: string | null; set_at: string }

const input = 'mt-1 w-full rounded-lg border px-3 py-2 text-sm text-[var(--color-text)] outline-none focus:ring-2'
const st = { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }
const KIND_ICON: Record<string, React.ElementType> = { lesson: BookOpen, visit: MapPin, consultation: MessagesSquare, credit: Award }
const KIND_COLOR: Record<string, string> = { lesson: '#2563eb', visit: '#c2410c', consultation: '#7c3aed', credit: '#15803d' }

function useDb() {
  const router = useRouter()
  const { t } = useI18n()
  return {
    t,
    async run(q: PromiseLike<{ error: { message: string } | null }>, ok?: string) {
      const { error } = await q
      if (error) { notifyError(dbMsg(error.message, t)); return false }
      if (ok) notify(ok)
      router.refresh()
      return true
    },
  }
}

const fmtDate = (d: string, locale: string) => new Date(d + 'T12:00:00+05:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })

export function PrintButton() {
  const { t } = useI18n()
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium print:hidden" style={st}>
      <Printer size={15} /> {t('pr.print')}
    </button>
  )
}

// ——— план: занятия / выезды / консультации / зачёт ———
export function PlanEditor({ practiceId, sessions, canManage, startsOn, endsOn, locale }: {
  practiceId: string; sessions: Session[]; canManage: boolean; startsOn: string; endsOn: string; locale: string
}) {
  const { t, run } = useDb()
  // новое занятие — не раньше сегодня (прошедшие уже не планируют); у старого занятия дату можно не трогать
  const today = almatyToday()
  const minNew = startsOn > today ? startsOn : today
  const blank = { on_date: minNew, start_time: '', kind: 'lesson', topic: '', place: '', note: '' }
  const [form, setForm] = useState<(typeof blank & { id?: string }) | null>(null)
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form || busy) return
    setBusy(true)
    const supabase = createClient()
    const row = { on_date: form.on_date, start_time: form.start_time || null, kind: form.kind, topic: form.topic.trim(), place: form.place.trim() || null, note: form.note.trim() || null }
    const ok = await run(form.id
      ? supabase.from('practice_sessions').update(row).eq('id', form.id)
      : supabase.from('practice_sessions').insert({ ...row, practice_id: practiceId }), t('pr.saved'))
    setBusy(false)
    if (ok) setForm(null)
  }

  return (
    <section className="mb-4 break-inside-avoid rounded-xl border p-4 sm:p-5" style={cardStyle}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('pr.plan')}</h2>
          {canManage && <p className="text-xs text-gray-500 print:hidden">{t('pr.plan_hint')}</p>}
        </div>
        {canManage && !form && (
          <button type="button" onClick={() => setForm({ ...blank })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-medium print:hidden" style={st}>
            <Plus size={15} /> {t('pr.add_session')}
          </button>
        )}
      </div>

      {form && (
        <form onSubmit={save} className="mb-3 grid gap-2 rounded-lg border p-3 sm:grid-cols-4 print:hidden" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
          <label className="text-xs text-gray-500">{t('pr.f_date')}
            <input type="date" required min={form.id ? startsOn : minNew} max={endsOn} className={input} style={st} value={form.on_date} onChange={(e) => setForm({ ...form, on_date: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500">{t('pr.f_time')}
            <input type="time" className={input} style={st} value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_kind')}
            <select className={input} style={st} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {['lesson', 'visit', 'consultation', 'credit'].map((k) => <option key={k} value={k}>{t(`pr.s_${k}` as Key)}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_topic')}
            <input required minLength={2} maxLength={200} className={input} style={st} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_place')}
            <input maxLength={200} className={input} style={st} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
          </label>
          <div className="flex gap-2 sm:col-span-4">
            <button disabled={busy} className="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('pr.save')}</button>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg border px-3 py-2 text-sm" style={st}><X size={15} /></button>
          </div>
        </form>
      )}

      {sessions.length === 0 ? (
        <p className="text-sm text-gray-500">{t('pr.plan_empty')}</p>
      ) : (
        <ul className="space-y-1.5">
          {sessions.map((s) => {
            const Icon = KIND_ICON[s.kind] ?? BookOpen
            return (
              <li key={s.id} className="flex items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-black/[0.03]">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ color: KIND_COLOR[s.kind], background: `${KIND_COLOR[s.kind]}1a` }}><Icon size={15} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{s.topic}</p>
                  <p className="text-xs text-gray-500">
                    {fmtDate(s.on_date, locale)}{s.start_time ? `, ${s.start_time.slice(0, 5)}` : ''} · {t(`pr.s_${s.kind}` as Key)}{s.place ? ` · ${s.place}` : ''}
                  </p>
                </div>
                {canManage && (
                  <div className="flex shrink-0 gap-1 print:hidden">
                    <button type="button" title={t('pr.edit')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                      onClick={() => setForm({ id: s.id, on_date: s.on_date, start_time: s.start_time?.slice(0, 5) ?? '', kind: s.kind, topic: s.topic, place: s.place ?? '', note: s.note ?? '' })}><Pencil size={14} /></button>
                    <button type="button" title={t('pr.delete')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                      onClick={() => confirm(t('pr.delete_q')) && run(createClient().from('practice_sessions').delete().eq('id', s.id))}><Trash2 size={14} /></button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ——— дневник: записи студента + замечания руководителя ———
export function Diary({ practiceId, entries, sessions, canWrite, canNote, locked, startsOn, endsOn, today, locale }: {
  practiceId: string; entries: Entry[]; sessions: Session[]; canWrite: boolean; canNote: boolean; locked: boolean
  startsOn: string; endsOn: string; today: string; locale: string
}) {
  const { t, run } = useDb()
  const maxDay = today < endsOn ? today : endsOn
  const [form, setForm] = useState<{ id?: string; on_date: string; content: string; hours: string } | null>(null)
  const [note, setNote] = useState<{ id: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const total = entries.reduce((a, e) => a + Number(e.hours ?? 0), 0)
  const sessionOn = (d: string) => sessions.filter((s) => s.on_date === d)
  // прогресс: сколько рабочих дней (без воскресений) от начала практики до сегодня заполнено
  const lastDay = today < endsOn ? today : endsOn
  let workdays = 0
  for (let d = new Date(startsOn + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= lastDay; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== 0) workdays++
  }
  const filled = new Set(entries.map((e) => e.on_date)).size
  const pct = workdays > 0 ? Math.min(100, Math.round((filled / workdays) * 100)) : 0
  // часы досчитывают до нового значения после добавления записи
  const prevTotal = useRef(total)
  const [fromH, setFromH] = useState<number | null>(null)
  useEffect(() => {
    if (prevTotal.current !== total) {
      setFromH(prevTotal.current)
      prevTotal.current = total
    }
  }, [total])
  const hoursShown = useCountUp(total, fromH, 800)
  // полоса «въезжает» при открытии
  const [barOn, setBarOn] = useState(false)
  useEffect(() => { const r = requestAnimationFrame(() => setBarOn(true)); return () => cancelAnimationFrame(r) }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form || busy) return
    setBusy(true)
    const supabase = createClient()
    const sess = sessionOn(form.on_date)[0]
    const row = { content: form.content.trim(), hours: form.hours ? Number(form.hours) : null }
    const ok = await run(form.id
      ? supabase.from('practice_entries').update(row).eq('id', form.id)
      : supabase.from('practice_entries').insert({ ...row, practice_id: practiceId, on_date: form.on_date, session_id: sess?.id ?? null }), t('pr.saved'))
    setBusy(false)
    if (ok) setForm(null)
  }

  async function saveNote(e: React.FormEvent) {
    e.preventDefault()
    if (!note || busy) return
    setBusy(true)
    const ok = await run(createClient().from('practice_entries').update({ supervisor_note: note.text.trim() || null }).eq('id', note.id), t('pr.saved'))
    setBusy(false)
    if (ok) setNote(null)
  }

  return (
    <section className="mb-4 rounded-xl border p-4 sm:p-5" style={cardStyle}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('pr.diary')}</h2>
          <p className="text-xs text-gray-500">{locked ? <span className="inline-flex items-center gap-1"><Lock size={11} /> {t('pr.locked')}</span> : canWrite ? <span className="print:hidden">{t('pr.diary_hint')}</span> : null}</p>
        </div>
        {total > 0 && <span className="text-xs font-medium text-gray-500 tabular-nums">{t('pr.hours_total', { n: Math.round(hoursShown * 10) / 10 })}</span>}
        {canWrite && !form && (
          <button type="button" onClick={() => setForm({ on_date: maxDay < startsOn ? startsOn : maxDay, content: '', hours: '' })}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-white print:hidden" style={{ background: 'var(--color-primary)' }}>
            <Plus size={15} /> {t('pr.add_entry')}
          </button>
        )}
      </div>

      {workdays > 0 && (
        <div className="mb-3">
          <div className="mb-1 flex justify-between text-[11px] text-gray-500">
            <span>{t('pr.progress', { n: filled, total: workdays })}</span>
            <span className="tabular-nums">{pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
            <div className="pr-bar-fill h-full rounded-full" style={{ width: `${barOn ? pct : 0}%`, background: pct >= 80 ? '#15803d' : pct >= 50 ? '#d97706' : 'var(--color-primary)' }} />
          </div>
        </div>
      )}

      {form && (
        <form onSubmit={save} className="mb-3 grid gap-2 rounded-lg border p-3 sm:grid-cols-4 print:hidden" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_date')}
            <input type="date" required disabled={!!form.id} min={startsOn} max={maxDay} className={input} style={st} value={form.on_date} onChange={(e) => setForm({ ...form, on_date: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_hours')}
            <input type="number" min={0.5} max={12} step={0.5} className={input} style={st} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </label>
          {sessionOn(form.on_date).length > 0 && (
            <p className="text-xs text-gray-500 sm:col-span-4">{sessionOn(form.on_date).map((s) => `${t(`pr.s_${s.kind}` as Key)}: ${s.topic}`).join(' · ')}</p>
          )}
          <label className="text-xs text-gray-500 sm:col-span-4">{t('pr.f_content')}
            <textarea required minLength={3} maxLength={3000} rows={4} className={input} style={st} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
          </label>
          <div className="flex gap-2 sm:col-span-4">
            <button disabled={busy} className="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('pr.save')}</button>
            <button type="button" onClick={() => setForm(null)} className="rounded-lg border px-3 py-2 text-sm" style={st}><X size={15} /></button>
          </div>
        </form>
      )}

      {entries.length === 0 ? (
        <p className="text-sm text-gray-500">{t('pr.diary_empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="break-inside-avoid border-t align-top first:border-t-0" style={{ borderColor: 'var(--color-border)' }}>
                <td className="w-24 py-2 pr-3 text-xs text-gray-500 sm:w-28">
                  {fmtDate(e.on_date, locale)}
                  {e.hours ? <span className="block">{e.hours} {t('pr.f_hours').toLowerCase()}</span> : null}
                </td>
                <td className="py-2">
                  <p className="whitespace-pre-line">{e.content}</p>
                  {e.supervisor_note && note?.id !== e.id && (
                    <p className="mt-1.5 rounded-lg px-2.5 py-1.5 text-xs" style={{ background: 'var(--tint-red)' }}>
                      <span className="font-semibold">{t('pr.note')}:</span> {e.supervisor_note}
                    </p>
                  )}
                  {note?.id === e.id && (
                    <form onSubmit={saveNote} className="mt-1.5 flex gap-2 print:hidden">
                      <input autoFocus maxLength={1000} className="flex-1 rounded-lg border px-2.5 py-1.5 text-sm" style={st} value={note.text} onChange={(x) => setNote({ ...note, text: x.target.value })} />
                      <button disabled={busy} className="rounded-lg px-3 py-1.5 text-xs font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('pr.save')}</button>
                      <button type="button" onClick={() => setNote(null)} className="rounded-lg border px-2 text-xs" style={st}><X size={13} /></button>
                    </form>
                  )}
                </td>
                <td className="w-16 py-2 text-right print:hidden">
                  {canWrite && (
                    <span className="inline-flex gap-0.5">
                      <button type="button" title={t('pr.edit')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                        onClick={() => setForm({ id: e.id, on_date: e.on_date, content: e.content, hours: e.hours ? String(e.hours) : '' })}><Pencil size={14} /></button>
                      <button type="button" title={t('pr.delete')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                        onClick={() => confirm(t('pr.delete_q')) && run(createClient().from('practice_entries').delete().eq('id', e.id))}><Trash2 size={14} /></button>
                    </span>
                  )}
                  {canNote && !locked && note?.id !== e.id && (
                    <button type="button" title={t('pr.add_note')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                      onClick={() => setNote({ id: e.id, text: e.supervisor_note ?? '' })}><MessageSquareText size={15} /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

// ——— итог: зачёт/незачёт или оценка + характеристика ———
export function ResultBox({ practiceId, studentId, result, resultType, canManage }: {
  practiceId: string; studentId: string; result: Result | null; resultType: string; canManage: boolean
}) {
  const { t, run } = useDb()
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ passed: result?.passed ?? true, score: result?.score?.toString() ?? '', comment: result?.comment ?? '' })
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    // при оценке «зачтено» база вычислит сама: score ≥ pass_min()
    const row = { practice_id: practiceId, student_id: studentId, passed: f.passed, score: resultType === 'grade' && f.score !== '' ? Number(f.score) : null, comment: f.comment.trim() || null }
    const ok = await run(createClient().from('practice_results').upsert(row, { onConflict: 'practice_id,student_id' }), t('pr.saved'))
    setBusy(false)
    if (ok) setEdit(false)
  }

  return (
    <section className="break-inside-avoid rounded-xl border p-4 sm:p-5" style={cardStyle}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="flex-1 font-semibold">{t('pr.result')}</h2>
        {canManage && !edit && (
          <button type="button" onClick={() => setEdit(true)} className="rounded-lg border px-3 py-1.5 text-sm font-medium print:hidden" style={st}>{result ? t('pr.edit') : t('pr.set_result')}</button>
        )}
      </div>
      {edit ? (
        <form onSubmit={save} className="grid gap-2 sm:grid-cols-2 print:hidden">
          {resultType === 'grade' ? (
            <label className="text-xs text-gray-500">{t('pr.f_score')}
              <input type="number" required min={0} max={100} className={input} style={st} value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} />
            </label>
          ) : (
            <div className="flex gap-2 text-sm sm:col-span-2">
              {[true, false].map((v) => (
                <button key={String(v)} type="button" onClick={() => setF({ ...f, passed: v })} className="rounded-lg border px-3 py-1.5 font-medium"
                  style={f.passed === v ? { background: v ? '#15803d' : '#b91c1c', color: '#fff', borderColor: 'transparent' } : st}>
                  {v ? t('pr.passed') : t('pr.failed')}
                </button>
              ))}
            </div>
          )}
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_comment')}
            <textarea rows={4} maxLength={2000} className={input} style={st} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={busy} className="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('pr.save')}</button>
            <button type="button" onClick={() => setEdit(false)} className="rounded-lg border px-3 py-2 text-sm" style={st}>{t('pr.cancel')}</button>
          </div>
        </form>
      ) : result ? (
        <div className="text-sm">
          <p className="font-semibold" style={{ color: result.passed ? '#15803d' : '#b91c1c' }}>
            {result.passed ? t('pr.passed') : t('pr.failed')}{result.score !== null ? ` · ${result.score}` : ''}
          </p>
          {result.comment && <p className="mt-1 whitespace-pre-line">{result.comment}</p>}
        </div>
      ) : (
        <p className="text-sm text-gray-500">{t('pr.no_result')}</p>
      )}
    </section>
  )
}
