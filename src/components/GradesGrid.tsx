'use client'

import { notifyError } from '@/lib/notify'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Plus, X } from 'lucide-react'
import PraiseButton from './PraiseButton'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { almatyToday } from '@/lib/dates'

type Student = { id: string; full_name: string | null; email: string }
type Grade = { id: string; student_id: string; lesson_date: string; value: number }

function gradeColor(value: number) {
  if (value >= 80) return { bg: '#EAF7EF', text: '#16803D' }
  if (value >= 50) return { bg: '#FEF6E7', text: '#B45309' }
  return { bg: '#FCE9E9', text: '#B91C2C' }
}

function formatDateShort(iso: string) {
  return fmtDM(iso)
}

export default function GradesGrid({
  students,
  initialGrades,
  subjectId,
  groupId,
}: {
  students: Student[]
  initialGrades: Grade[]
  subjectId: string
  groupId: string
}) {
  const { t, lang } = useI18n()
  const supabase = createClient()
  const [grades, setGrades] = useState<Grade[]>(initialGrades)
  const [editing, setEditing] = useState<{ studentId: string; date: string } | null>(null)
  const [draftValue, setDraftValue] = useState('')
  const [addingDate, setAddingDate] = useState(false)
  const [newDate, setNewDate] = useState(() => almatyToday())
  const [saving, setSaving] = useState(false)

  const dates = Array.from(new Set(grades.map((g) => g.lesson_date))).sort()

  function gradeFor(studentId: string, date: string) {
    return grades.find((g) => g.student_id === studentId && g.lesson_date === date)
  }

  function openEditor(studentId: string, date: string) {
    const existing = gradeFor(studentId, date)
    setDraftValue(existing ? String(existing.value) : '')
    setEditing({ studentId, date })
  }

  async function saveGrade() {
    if (!editing) return
    const { studentId, date } = editing

    if (draftValue.trim() === '') {
      const existing = gradeFor(studentId, date)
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

    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }

    const { data, error } = await supabase
      .from('grades')
      .upsert(
        {
          student_id: studentId,
          subject_id: subjectId,
          group_id: groupId,
          teacher_id: user.id,
          lesson_date: date,
          value: numValue,
        },
        { onConflict: 'student_id,subject_id,group_id,lesson_date' }
      )
      .select()
      .single()

    setSaving(false)

    if (error) {
      notifyError(t('grades.94') + dbMsg(error.message, t))
      return
    }

    setGrades((prev) => {
      const withoutOld = prev.filter((g) => !(g.student_id === studentId && g.lesson_date === date))
      return [...withoutOld, data as Grade]
    })
    setEditing(null)
  }

  function addDateColumn() {
    if (!newDate || newDate > almatyToday()) return
    if (dates.includes(newDate)) {
      setAddingDate(false)
      return
    }
    setGrades((prev) => [...prev, { id: `placeholder-${newDate}`, student_id: '__placeholder__', lesson_date: newDate, value: 0 }])
    setAddingDate(false)
  }

  const visibleDates = dates.length > 0 ? dates : []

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
                {visibleDates.map((date) => (
                  <th
                    key={date}
                    className="px-3 py-3 text-center font-medium text-gray-600 border-b whitespace-nowrap"
                    style={{ borderColor: 'var(--color-border)', minWidth: 64 }}
                  >
                    {formatDateShort(date)}
                  </th>
                ))}
                <th className="px-2 py-3 border-b" style={{ borderColor: 'var(--color-border)' }}>
                  {!addingDate ? (
                    <button
                      onClick={() => setAddingDate(true)}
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
                        max={almatyToday()}
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="border rounded-md px-1.5 py-1 text-xs"
                        style={{ borderColor: 'var(--color-border)' }}
                      />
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
                  {visibleDates.map((date) => {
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

                    return (
                      <td key={date} className="px-1.5 py-1.5 text-center" style={{ borderColor: 'var(--color-border)' }}>
                        <button
                          onClick={() => openEditor(s.id, date)}
                          className="w-9 h-8 rounded-md text-sm font-semibold mx-auto flex items-center justify-center transition-transform hover:scale-105"
                          style={
                            colors
                              ? { background: colors.bg, color: colors.text }
                              : { background: 'transparent', color: '#D8D5CF', border: '1px dashed var(--color-border)' }
                          }
                        >
                          {g ? g.value : '+'}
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
                  <td colSpan={visibleDates.length + 2} className="px-4 py-6 text-gray-400 text-center">
                    {t('grades.98')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-gray-400">
        {t('grid.hint')}
      </p>
    </div>
  )
}
