'use client'

import { notifyError } from '@/lib/notify'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Plus, X, Check, Clock, Ban, ShieldCheck } from 'lucide-react'
import PraiseButton from './PraiseButton'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'
import { fmtDM } from '@/lib/i18n/units'
import { almatyToday } from '@/lib/dates'

type Student = { id: string; full_name: string | null; email: string }
type Status = 'present' | 'late' | 'absent' | 'excused'
type Row = { id: string; student_id: string; lesson_date: string; status: Status }

const ORDER: (Status | null)[] = [null, 'present', 'late', 'absent', 'excused']

const LOOK: Record<Status, { bg: string; fg: string; Icon: typeof Check; label: Key }> = {
  present: { bg: 'var(--tint-green)', fg: '#15803D', Icon: Check, label: 'grades.92' },
  late: { bg: 'var(--tint-amber)', fg: '#B45309', Icon: Clock, label: 'grades.77' },
  absent: { bg: 'var(--tint-red)', fg: '#C41230', Icon: Ban, label: 'grades.76' },
  excused: { bg: 'var(--tint-blue)', fg: '#1D4E89', Icon: ShieldCheck, label: 'grades.93' },
}

function fmtShort(iso: string) {
  return fmtDM(iso)
}

export default function AttendanceGrid({
  students,
  initialRows,
  subjectId,
  groupId,
}: {
  students: Student[]
  initialRows: Row[]
  subjectId: string
  groupId: string
}) {
  const { t, lang } = useI18n()
  const supabase = createClient()
  const [rows, setRows] = useState<Row[]>(initialRows)
  const [busy, setBusy] = useState<string | null>(null)
  const [addingDate, setAddingDate] = useState(false)
  const [newDate, setNewDate] = useState(() => almatyToday())
  const [extraDates, setExtraDates] = useState<string[]>([])

  const dates = Array.from(new Set([...rows.map((r) => r.lesson_date), ...extraDates])).sort()

  function cellFor(studentId: string, date: string) {
    return rows.find((r) => r.student_id === studentId && r.lesson_date === date)
  }

  async function cycle(studentId: string, date: string) {
    const key = `${studentId}-${date}`
    setBusy(key)
    const current = cellFor(studentId, date)
    const idx = ORDER.indexOf(current?.status ?? null)
    const next = ORDER[(idx + 1) % ORDER.length]

    if (next === null) {
      if (current) {
        setRows((prev) => prev.filter((r) => r.id !== current.id))
        // нет прав — сервер ничего не удалит без ошибки: возвращаем отметку и сообщаем
        const { data: gone, error } = await supabase.from('attendance').delete().eq('id', current.id).select('id')
        if (error || !gone?.length) {
          setRows((prev) => (prev.some((r) => r.id === current.id) ? prev : [...prev, current]))
          notifyError(t('grades.94') + (error ? dbMsg(error.message, t) : t('dberr.no_rights')))
        }
      }
      setBusy(null)
      return
    }

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setBusy(null); return }

    const { data, error } = await supabase
      .from('attendance')
      .upsert(
        {
          student_id: studentId,
          subject_id: subjectId,
          group_id: groupId,
          teacher_id: user.id,
          lesson_date: date,
          status: next,
        },
        { onConflict: 'student_id,subject_id,group_id,lesson_date' }
      )
      .select()
      .single()

    setBusy(null)
    if (error) {
      notifyError(t('grades.94') + dbMsg(error.message, t))
      return
    }
    setRows((prev) => [...prev.filter((r) => !(r.student_id === studentId && r.lesson_date === date)), data as Row])
  }

  async function markAllPresent(date: string) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const missing = students.filter((s) => !cellFor(s.id, date))
    if (missing.length === 0) return
    setBusy(`col-${date}`)
    const payload = missing.map((s) => ({
      student_id: s.id,
      subject_id: subjectId,
      group_id: groupId,
      teacher_id: user.id,
      lesson_date: date,
      status: 'present' as const,
    }))
    const { data, error } = await supabase
      .from('attendance')
      .upsert(payload, { onConflict: 'student_id,subject_id,group_id,lesson_date' })
      .select()
    setBusy(null)
    if (error) {
      notifyError(t('grades.94') + dbMsg(error.message, t))
      return
    }
    setRows((prev) => [...prev, ...((data ?? []) as Row[])])
  }

  function addDateColumn() {
    if (!newDate || newDate > almatyToday()) return
    if (!dates.includes(newDate)) setExtraDates((prev) => [...prev, newDate])
    setAddingDate(false)
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--color-border)' }}>
        <div className="overflow-x-auto">
          <table className="border-collapse text-sm">
            <thead>
              <tr style={{ background: 'var(--color-bg)' }}>
                <th
                  className="sticky left-0 z-10 whitespace-nowrap border-b border-r px-4 py-3 text-left font-medium text-gray-600"
                  style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)', minWidth: 180 }}
                >
                  {t('grades.95')}
                </th>
                {dates.map((date) => (
                  <th
                    key={date}
                    className="border-b px-2 py-2 text-center font-medium text-gray-600"
                    style={{ borderColor: 'var(--color-border)', minWidth: 74 }}
                  >
                    <div>{fmtShort(date)}</div>
                    <button
                      onClick={() => markAllPresent(date)}
                      disabled={busy === `col-${date}`}
                      className="mt-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                      style={{ background: 'var(--tint-green)', color: '#15803D' }}
                    >
                      {t('grades.96')}
                    </button>
                  </th>
                ))}
                <th className="border-b px-2 py-3" style={{ borderColor: 'var(--color-border)' }}>
                  {!addingDate ? (
                    <button
                      onClick={() => setAddingDate(true)}
                      className="mx-auto flex h-8 w-8 items-center justify-center rounded-md text-white"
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
                        className="rounded-md border px-1.5 py-1 text-xs"
                        style={{ borderColor: 'var(--color-border)' }}
                      />
                      <button
                        onClick={addDateColumn}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white"
                        style={{ background: 'var(--color-primary)' }}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        onClick={() => setAddingDate(false)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400"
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
                    className="sticky left-0 z-10 whitespace-nowrap border-r px-4 py-2.5 font-medium"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    {s.full_name || s.email}
                  </td>
                  {dates.map((date) => {
                    const cell = cellFor(s.id, date)
                    const key = `${s.id}-${date}`
                    const look = cell ? LOOK[cell.status] : null
                    const Icon = look?.Icon
                    return (
                      <td key={date} className="px-1.5 py-1.5 text-center">
                        <button
                          onClick={() => cycle(s.id, date)}
                          disabled={busy === key}
                          title={look ? t(look.label) : undefined}
                          className="mx-auto flex h-8 w-9 items-center justify-center rounded-md transition-transform hover:scale-105"
                          style={
                            look
                              ? { background: look.bg, color: look.fg }
                              : { background: 'transparent', color: '#D8D5CF', border: '1px dashed var(--color-border)' }
                          }
                        >
                          {Icon ? <Icon size={15} /> : '·'}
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
                  <td colSpan={dates.length + 2} className="px-4 py-6 text-center text-gray-400">
                    {t('grades.98')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-gray-500">
        {(Object.entries(LOOK) as [Status, typeof LOOK.present][]).map(([k, v]) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span
              className="flex h-4 w-4 items-center justify-center rounded"
              style={{ background: v.bg, color: v.fg }}
            >
              <v.Icon size={10} />
            </span>
            {t(v.label)}
          </span>
        ))}
        <span>{t('grades.99')}</span>
      </div>
    </div>
  )
}
