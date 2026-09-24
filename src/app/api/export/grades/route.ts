import ExcelJS from 'exceljs'
import { createClient } from '@/lib/supabase/server'
import { currentAcademicYear } from '@/lib/thesis'

export const runtime = 'nodejs'

const FINAL_COLS = [
  { key: 'quarter-1', label: '1 четверть' },
  { key: 'quarter-2', label: '2 четверть' },
  { key: 'quarter-3', label: '3 четверть' },
  { key: 'quarter-4', label: '4 четверть' },
  { key: 'semester-1', label: '1 семестр' },
  { key: 'semester-2', label: '2 семестр' },
  { key: 'year-1', label: 'Год' },
  { key: 'exam-1', label: 'Экзамен' },
]

function fillColor(v: number) {
  if (v >= 80) return 'FFE6F4EA'
  if (v >= 50) return 'FFFDF1DC'
  return 'FFFCE8EB'
}

function inkColor(v: number) {
  if (v >= 80) return 'FF15803D'
  if (v >= 50) return 'FFB45309'
  return 'FFC41230'
}

function fmtDate(d: string) {
  const [, m, day] = d.slice(0, 10).split('-')
  return `${day}.${m}`
}

function styleHeader(row: ExcelJS.Row) {
  row.height = 22
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC41230' } }
    cell.alignment = { vertical: 'middle', horizontal: 'center' }
  })
}

function styleGradeCell(cell: ExcelJS.Cell, v: number) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillColor(v) } }
  cell.font = { bold: true, color: { argb: inkColor(v) } }
  cell.alignment = { horizontal: 'center' }
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const assignmentId = url.searchParams.get('a') || ''
  const year = Number(url.searchParams.get('y')) || currentAcademicYear()

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const { data: ts } = await supabase
    .from('teacher_subjects')
    .select('id, teacher_id, subject_id, group_id')
    .eq('id', assignmentId)
    .maybeSingle()
  if (!ts) return new Response('Not found', { status: 404 })

  const allowed = me?.role === 'admin' || (me?.role === 'teacher' && ts.teacher_id === user.id)
  if (!allowed) return new Response('Forbidden', { status: 403 })

  const [subjRes, groupRes, studentsRes, finalsRes] = await Promise.all([
    supabase.from('subjects').select('name').eq('id', ts.subject_id).maybeSingle(),
    supabase.from('groups').select('name').eq('id', ts.group_id).maybeSingle(),
    supabase.from('profiles').select('id, full_name, email').eq('role', 'student').eq('group_id', ts.group_id),
    supabase
      .from('final_grades')
      .select('student_id, period_type, period_number, value')
      .eq('subject_id', ts.subject_id)
      .eq('group_id', ts.group_id)
      .eq('academic_year', year),
  ])

  const grades: { student_id: string; value: number; lesson_date: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase
      .from('grades')
      .select('student_id, value, lesson_date')
      .eq('subject_id', ts.subject_id)
      .eq('group_id', ts.group_id)
      .not('lesson_date', 'is', null)
      .order('lesson_date')
      .range(from, from + 999)
    if (!data || data.length === 0) break
    grades.push(...data)
    if (data.length < 1000) break
  }

  const students = [...(studentsRes.data ?? [])].sort((a, b) =>
    (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '', 'ru')
  )
  const nameOf = (s: { full_name: string | null; email: string | null }) => s.full_name || s.email || '—'

  const dates = Array.from(new Set(grades.map((g) => g.lesson_date))).sort()
  const byStudent = new Map<string, Map<string, number>>()
  for (const g of grades) {
    if (!byStudent.has(g.student_id)) byStudent.set(g.student_id, new Map())
    byStudent.get(g.student_id)!.set(g.lesson_date, g.value)
  }

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Narxoz College Portal'
  wb.created = new Date()

  const ws = wb.addWorksheet('Журнал', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] })
  ws.addRow(['Студент', ...dates.map(fmtDate), 'Средний'])
  styleHeader(ws.getRow(1))
  ws.getColumn(1).width = 32
  for (let i = 0; i < dates.length; i++) ws.getColumn(i + 2).width = 8
  ws.getColumn(dates.length + 2).width = 11

  for (const s of students) {
    const marks = byStudent.get(s.id)
    const values = dates.map((d) => marks?.get(d) ?? null)
    const present = values.filter((v): v is number => v !== null)
    const avg = present.length ? Math.round((present.reduce((a, b) => a + b, 0) / present.length) * 10) / 10 : null
    const row = ws.addRow([nameOf(s), ...values, avg])
    values.forEach((v, i) => {
      if (v !== null) styleGradeCell(row.getCell(i + 2), v)
    })
    if (avg !== null) styleGradeCell(row.getCell(dates.length + 2), avg)
  }

  const wf = wb.addWorksheet('Итоги', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] })
  wf.addRow(['Студент', ...FINAL_COLS.map((c) => c.label)])
  styleHeader(wf.getRow(1))
  wf.getColumn(1).width = 32
  for (let i = 0; i < FINAL_COLS.length; i++) wf.getColumn(i + 2).width = 13

  const finalsBy = new Map<string, Map<string, number>>()
  for (const f of finalsRes.data ?? []) {
    if (!finalsBy.has(f.student_id)) finalsBy.set(f.student_id, new Map())
    finalsBy.get(f.student_id)!.set(`${f.period_type}-${f.period_number}`, f.value)
  }
  for (const s of students) {
    const marks = finalsBy.get(s.id)
    const values = FINAL_COLS.map((c) => marks?.get(c.key) ?? null)
    const row = wf.addRow([nameOf(s), ...values])
    values.forEach((v, i) => {
      if (v !== null) styleGradeCell(row.getCell(i + 2), v)
    })
  }

  const buf = await wb.xlsx.writeBuffer()
  const fileName = `Журнал_${subjRes.data?.name || 'предмет'}_${groupRes.data?.name || 'группа'}_${year}.xlsx`

  return new Response(buf as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="journal.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'Cache-Control': 'no-store',
    },
  })
}
