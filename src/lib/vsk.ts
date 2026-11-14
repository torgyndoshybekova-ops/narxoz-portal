// ВСК: типы и помощники для ведомости.

export type AsmKind = 'srs' | 'sros' | 'vsk'
// как принимают рубежный контроль
export const ASM_FORMATS = ['test', 'written', 'oral', 'project'] as const
export type AsmFormat = (typeof ASM_FORMATS)[number]
export type Assessment = {
  id: string; subject_id: string; group_id: string; teacher_id: string | null
  academic_year: number; semester: 1 | 2; vsk: 1 | 2; kind: AsmKind
  title: string; description: string | null; due_date: string | null; team_work: boolean
  format?: AsmFormat | null
}
export type Score = { assessment_id: string; student_id: string; value: number | null; team: number | null; comment: string | null }
export type ReportRow = {
  student_id: string; name: string | null
  v1_current: number | null; v1_srs: number | null; v1_sros: number | null; v1_ctrl: number | null; v1: number | null
  v2_current: number | null; v2_srs: number | null; v2_sros: number | null; v2_ctrl: number | null; v2: number | null
  admission: number | null; exam: number | null; final: number | null; has_exam: boolean
}
export type GradingSettings = { w_current: number; w_srs: number; w_sros: number; w_vsk: number; w_admission: number; w_exam: number; pass_min: number }

export const ASM_COLS = 'id, subject_id, group_id, teacher_id, academic_year, semester, vsk, kind, title, description, due_date, team_work, format'
export const KIND_COLOR: Record<AsmKind, string> = { srs: '#2563eb', sros: '#7c3aed', vsk: '#C41230' }

// учебный год начинается 1 сентября; 1-й семестр — сентябрь–декабрь, 2-й — январь–июнь;
// летом (июль–август) показываем итоги второго семестра прошедшего года
export function currentTerm(d = new Date()): { year: number; sem: 1 | 2 } {
  const m = Number(d.toLocaleDateString('en-US', { timeZone: 'Asia/Almaty', month: 'numeric' }))
  const y = Number(d.toLocaleDateString('en-US', { timeZone: 'Asia/Almaty', year: 'numeric' }))
  return m >= 9 ? { year: y, sem: 1 } : { year: y - 1, sem: 2 }
}

export const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(Math.round(Number(v) * 10) / 10))
export const tone = (v: number | null | undefined, pass = 50) =>
  v === null || v === undefined ? 'var(--color-border)' : v >= 90 ? '#16a34a' : v >= 75 ? '#65a30d' : v >= pass ? '#d97706' : '#dc2626'

// неделя семестра: 1-й семестр — с недели, где 1 сентября; 2-й — с недели, где 8 января (как vsk_bounds в базе)
export function semesterWeek(year: number, sem: 1 | 2, todayISO: string): number {
  const startDay = sem === 1 ? Date.UTC(year, 8, 1) : Date.UTC(year + 1, 0, 8)
  const monday = startDay - ((new Date(startDay).getUTCDay() + 6) % 7) * 86400000
  const [y, m, d] = todayISO.split('-').map(Number)
  return Math.floor((Date.UTC(y, m - 1, d) - monday) / 86400000 / 7) + 1
}
