// Курсовые работы: статусы и общие типы.
export type CwStatus = 'proposed' | 'approved' | 'rejected' | 'submitted' | 'defended'
export type CourseWork = {
  id: string; student_id: string; subject_id: string; supervisor_id: string | null
  academic_year: number; semester: 1 | 2; title: string; status: CwStatus
  reject_reason: string | null; supervisor_note: string | null; defense_date: string | null; grade: number | null
  created_at: string; updated_at: string
  subject?: string; student?: string | null; group?: string | null; supervisor?: string | null
}
export type CwStage = { id: string; work_id: string; title: string; due_date: string | null; sort: number; done: boolean; done_at: string | null }
export type CwFile = { id: string; work_id: string; path: string; name: string; size: number | null; uploaded_by: string | null; created_at: string }
export type CwRole = 'student' | 'supervisor' | 'staff' | 'parent'

export const CW_COLS = 'id, student_id, subject_id, supervisor_id, academic_year, semester, title, status, reject_reason, supervisor_note, defense_date, grade, created_at, updated_at'
export const CW_JOIN = `${CW_COLS}, subjects(name), student:profiles!course_works_student_id_fkey(full_name, groups!profiles_group_id_fkey(name)), supervisor:profiles!course_works_supervisor_id_fkey(full_name)`

export const CW_STATUS: Record<CwStatus, { color: string; bg: string; step: number }> = {
  proposed: { color: '#b45309', bg: '#FEF3C7', step: 0 },
  rejected: { color: '#b91c1c', bg: '#FEE2E2', step: 0 },
  approved: { color: '#1d4ed8', bg: '#DBEAFE', step: 1 },
  submitted: { color: '#7c3aed', bg: '#EDE9FE', step: 2 },
  defended: { color: '#15803d', bg: '#DCFCE7', step: 3 },
}

type One<T> = T | T[] | null | undefined
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
type Raw = CourseWork & { subjects?: One<{ name: string }>; student?: One<{ full_name: string | null; groups?: One<{ name: string }> }>; supervisor?: One<{ full_name: string | null }> }
// разворачивает вложенные связи PostgREST в плоские поля
export function flatWork(r: unknown): CourseWork {
  const x = r as Raw
  const st = one(x.student)
  return { ...x, subject: one(x.subjects)?.name ?? '?', student: st?.full_name ?? null, group: one(st?.groups)?.name ?? null, supervisor: one(x.supervisor)?.full_name ?? null }
}
export const fmtSize = (n: number | null) => (n == null ? '' : n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`)
