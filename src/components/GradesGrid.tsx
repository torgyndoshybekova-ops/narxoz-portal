'use client'

import { notifyError } from '@/lib/notify'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Plus, X, Lock } from 'lucide-react'
import PraiseButton from './PraiseButton'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { almatyToday } from '@/lib/dates'
import { GRADE_KINDS, KIND_ANY_DAY, FREE_EDIT_DAYS, isGradeKind, kindName, kindShort, type GradeKind } from '@/lib/gradeKinds'
import { KindTag } from './GradeBadge'
import { Modal } from '@/components/chat/ChatExtras'

// Журнал преподавателя. Правила (будущее, расписание, 7 дней, закрытие после итоговой) проверяет база —
// здесь только подсказки и запрос причины, чтобы не получать ошибку на ровном месте.

type Student = { id: string; full_name: string | null; email: string }
type Grade = { id: string; student_id: string; lesson_date: string; value: number; kind?: string | null }
type Pending = { studentId: string; date: string; value: number }

function gradeColor(value: number) {
  if (value >= 80) return { bg: '#EAF7EF', text: '#16803D' }
  if (value >= 50) return { bg: '#FEF6E7', text: '#B45309' }
  return { bg: '#FCE9E9', text: '#B91C2C' }
}

// дата YYYY-MM-DD на n дней раньше
function minusDays(ymd: string, n: number) {
  const d = new Date(ymd + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}
// день недели 1–7 (пн–вс), как day_of_week в расписании
const isoDow = (ymd: string) => ((new Date(ymd + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1

export default function GradesGrid({
  students,
  initialGrades,
  subjectId,
  groupId,
  lessonDays = [],
}: {
  students: Student[]
  initialGrades: Grade[]
  subjectId: string
  groupId: string
  lessonDays?: number[]
}) {
  const { t } = useI18n()
  const supabase = createClient()
  const [grades, setGrades] = useState<Grade[]>(initialGrades)
  const [editing, setEditing] = useState<{ studentId: string; date: string } | null>(null)
  const [draftValue, setDraftValue] = useState('')
  const [addingDate, setAddingDate] = useState(false)
  const [newDate, setNewDate] = useState(() => almatyToday())
  const [newKind, setNewKind] = useState<GradeKind>('current')
  const [colKinds, setColKinds] = useState<Record<string, GradeKind>>({})
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [reason, setReason] = useState('')

  const today = almatyToday()
  const freeFrom = minusDays(today, FREE_EDIT_DAYS)
  const dates = Array.from(new Set(grades.map((g) => g.lesson_date))).sort()

  function gradeFor(studentId: string, date: string) {
    return grades.find((g) => g.student_id === studentId && g.lesson_date === date)
  }
  // тип колонки: выбранный при добавлении или тип уже стоящих в этот день оценок
  function kindOf(date: string): GradeKind {
    if (colKinds[date]) return colKinds[date]
    const k = grades.find((g) => g.lesson_date === date && g.student_id !== '__placeholder__')?.kind
    return isGradeKind(k) ? k : 'current'
  }

  function openEditor(studentId: string, date: string) {
    const existing = gradeFor(studentId, date)
    setDraftValue(existing ? String(existing.value) : '')
    setEditing({ studentId, date })
  }

  async function write(p: Pending, changeReason: string | null) {
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return false }
    const { data, error } = await supabase
      .from('grades')
      .upsert(
        {
          student_id: p.studentId,
          subject_id: subjectId,
          group_id: groupId,
          teacher_id: user.id,
          lesson_date: p.date,
          value: p.value,
          kind: kindOf(p.date),
          change_reason: changeReason,
        },
        { onConflict: 'student_id,subject_id,group_id,lesson_date' }
      )
      .select()
      .single()
    setSaving(false)
    if (error) {
      notifyError(t('grades.94') + dbMsg(error.message, t))
      return false
    }
    setGrades((prev) => [...prev.filter((g) => !(g.student_id === p.studentId && g.lesson_date === p.date)), data as Grade])
    return true
  }

  async function saveGrade() {
    if (!editing || pending) return
    const { studentId, date } = editing
    const existing = gradeFor(studentId, date)

    if (draftValue.trim() === '') {
      if (existing) {
        setGrades((prev) => prev.filter((g) => g.id !== existing.id))
        // запрет RLS возвращает 0 строк без ошибки — тогда возвращаем оценку на место
        const { data: gone, error } = await supabase.from('grades').delete().eq('id', existing.id).select('id')
        if (error || !gone?.length) {
          setGrades((prev) => (prev.some((g) => g.id === existing.id) ? prev : [...prev, existing]))
          notifyError(t('grades.94') + (error ? dbMsg(error.message, t) : t('dberr.no_rights')))
        }
      }
      setEditing(null)
      return
    }

    const numValue = Number(draftValue)
    if (Number.isNaN(numValue) || numValue < 0 || numValue > 100) return
    if (existing && existing.value === numValue) { setEditing(null); return }

    // старше 7 дней — сначала причина (новая оценка СРС/СРОС на дату срока — без причины, как и в базе)
    const late = date < freeFrom && !(!existing && KIND_ANY_DAY.includes(kindOf(date)))
    if (late) {
      setReason('')
      setPending({ studentId, date, value: numValue })
      return
    }
    if (await write({ studentId, date, value: numValue }, null)) setEditing(null)
  }

  async function confirmReason(e: React.FormEvent) {
    e.preventDefault()
    if (!pending || reason.trim().length < 5) return
    if (await write(pending, reason.trim())) {
      setPending(null)
      setEditing(null)
    }
  }

  function addDateColumn() {
    if (!newDate || newDate > today) return notifyError(t('gk.e_future'))
    if (lessonDays.length && !KIND_ANY_DAY.includes(newKind) && !lessonDays.includes(isoDow(newDate))) {
      return notifyError(t('gk.e_schedule'))
    }
    if (!dates.includes(newDate)) {
      setGrades((prev) => [...prev, { id: `placeholder-${newDate}`, student_id: '__placeholder__', lesson_date: newDate, value: 0 }])
    }
    setColKinds((prev) => ({ ...prev, [newDate]: newKind }))
    setAddingDate(false)
  }

  return (
    <div className="space-y-3">
      <div className="rounded-md border overflow-hidden" style={{ borderColor: 'var(--color-border)' }}>
        <div className="overflow-x-auto">
          <table className="text-sm border-collapse">
            <thead>
              <tr style={{ background: 'var(--color-bg)' }}>
                <th
                  className="sticky left-0 z-10 px-4 py-3 text-left font-medium text-gray-600 border-b border-r whitespace-nowrap"
                  style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)', minWidth: 180 }}
                >
                  {t('grades.95')}
                </th>
                {dates.map((date) => {
                  const k = kindOf(date)
                  return (
                    <th
                      key={date}
                      className="px-3 py-2 text-center font-medium text-gray-600 border-b whitespace-nowrap"
                      style={{ borderColor: 'var(--color-border)', minWidth: 64 }}
                      title={`${t(kindName(k))}${date < freeFrom ? ' · ' + t('gk.late_hint') : ''}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {fmtDM(date)}
                        {date < freeFrom && <Lock size={10} className="text-gray-400" />}
                      </span>
                      {k !== 'current' && <span className="mt-0.5 block"><KindTag label={t(kindShort(k))} inline /></span>}
                    </th>
                  )
                })}
                <th className="px-2 py-3 border-b" style={{ borderColor: 'var(--color-border)' }}>
                  {!addingDate ? (
                    <button
                      onClick={() => { setNewKind('current'); setAddingDate(true) }}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-white mx-auto"
                      style={{ background: 'var(--color-primary)' }}
                      aria-label={t('grades.97')}
                    >
                      <Plus size={16} />
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <input
                        type="date"
                        max={today}
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="border rounded-md px-1.5 py-1 text-xs"
                        style={{ borderColor: 'var(--color-border)' }}
                      />
                      <select
                        value={newKind}
                        onChange={(e) => setNewKind(e.target.value as GradeKind)}
                        aria-label={t('gk.kind')}
                        className="border rounded-md px-1 py-1 text-xs"
                        style={{ borderColor: 'var(--color-border)' }}
                      >
                        {GRADE_KINDS.map((k) => <option key={k} value={k}>{t(kindName(k))}</option>)}
                      </select>
                      <button
                        onClick={addDateColumn}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                        style={{ background: 'var(--color-primary)' }}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        onClick={() => setAddingDate(false)}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-gray-400 shrink-0"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id} className="border-b last:border-0" style={{ borderColor: 'var(--color-border)' }}>
                  <td
                    className="sticky left-0 z-10 px-4 py-2.5 font-medium border-r whitespace-nowrap"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    {s.full_name || s.email}
                  </td>
                  {dates.map((date) => {
                    const g = gradeFor(s.id, date)
                    const isEditing = editing?.studentId === s.id && editing?.date === date

                    if (isEditing) {
                      return (
                        <td key={date} className="px-1.5 py-1.5 text-center" style={{ borderColor: 'var(--color-border)' }}>
                          <input
                            autoFocus
                            type="number"
                            min={0}
                            max={100}
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveGrade()
                              if (e.key === 'Escape') setEditing(null)
                            }}
                            onBlur={saveGrade}
                            disabled={saving}
                            className="w-12 text-center border rounded-md py-1 text-sm focus:outline-none focus:ring-2"
                            style={{ borderColor: 'var(--color-primary)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
                          />
                        </td>
                      )
                    }

                    const colors = g ? gradeColor(g.value) : null
                    const gk = g && isGradeKind(g.kind) ? g.kind : 'current'

                    return (
                      <td key={date} className="px-1.5 py-1.5 text-center" style={{ borderColor: 'var(--color-border)' }}>
                        <button
                          onClick={() => openEditor(s.id, date)}
                          title={g && gk !== 'current' ? t(kindName(gk)) : undefined}
                          className="relative w-9 h-8 rounded-md text-sm font-semibold mx-auto flex items-center justify-center transition-transform hover:scale-105"
                          style={
                            colors
                              ? { background: colors.bg, color: colors.text }
                              : { background: 'transparent', color: '#D8D5CF', border: '1px dashed var(--color-border)' }
                          }
                        >
                          {g ? g.value : '+'}
                          {g && gk !== kindOf(date) && gk !== 'current' && <KindTag label={t(kindShort(gk))} />}
                        </button>
                      </td>
                    )
                  })}
                  <td className="px-2 py-2.5 text-center">
                    <PraiseButton studentId={s.id} studentName={s.full_name || s.email} />
                  </td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={dates.length + 2} className="px-4 py-6 text-gray-400 text-center">
                    {t('grades.98')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-gray-400">
        {t('grid.hint')} {t('gk.rules')}
      </p>

      {pending && (
        <Modal title={t('gk.reason_title')} onClose={() => { setPending(null); setEditing(null) }}>
          <form onSubmit={confirmReason} className="space-y-3 p-4">
            <p className="text-sm text-gray-600">{t('gk.reason_hint', { n: FREE_EDIT_DAYS })}</p>
            <input
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder={t('gk.reason_ph')}
              className="w-full rounded-lg border px-3 py-2.5 text-sm"
              style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}
            />
            <button
              disabled={saving || reason.trim().length < 5}
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg text-sm font-medium text-white disabled:opacity-50"
              style={{ background: 'var(--color-primary)' }}
            >
              {t('gk.reason_save')}
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
