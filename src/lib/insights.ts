export type Insight = {
  key: string
  text: string
  href?: string
}

const FALL_THRESHOLD = 15
const ABSENCE_STREAK = 3

type GradeRow = { value: number; lesson_date: string }
type AttRow = { status: string; lesson_date: string }
type Maybe<T> = T | T[] | null | undefined

function pickOne<T>(x: Maybe<T>): T | null {
  if (Array.isArray(x)) return x[0] ?? null
  return x ?? null
}

function pluralize(n: number, forms: [string, string, string]) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return forms[0]
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1]
  return forms[2]
}

function fallingAvg(rows: GradeRow[]): { before: number; after: number } | null {
  const sorted = [...rows].sort((a, b) => (a.lesson_date < b.lesson_date ? -1 : 1))
  const n = sorted.length
  const recentN = Math.min(3, Math.floor(n / 2))
  if (recentN < 2) return null
  const recent = sorted.slice(n - recentN)
  const older = sorted.slice(0, n - recentN)
  if (older.length < recentN) return null
  const avg = (arr: GradeRow[]) => arr.reduce((s, g) => s + g.value, 0) / arr.length
  const before = avg(older)
  const after = avg(recent)
  if (before - after >= FALL_THRESHOLD) {
    return { before: Math.round(before), after: Math.round(after) }
  }
  return null
}

function absenceStreak(rows: AttRow[]): number {
  const sorted = [...rows].sort((a, b) => (a.lesson_date > b.lesson_date ? -1 : 1))
  let streak = 0
  for (const r of sorted) {
    if (r.status === 'absent') streak++
    else break
  }
  return streak
}

type SupaLike = {
  from: (table: string) => {
    select: (q: string) => {
      eq: (col: string, val: string) => Promise<{ data: unknown[] | null }>
    }
  }
}

export async function studentInsights(supabase: SupaLike, studentId: string): Promise<Insight[]> {
  const [gradesRes, attRes] = await Promise.all([
    supabase.from('grades').select('subject_id, value, lesson_date, subjects(name)').eq('student_id', studentId),
    supabase.from('attendance').select('subject_id, status, lesson_date, subjects(name)').eq('student_id', studentId),
  ])

  const grades = (gradesRes.data ?? []) as unknown as {
    subject_id: string
    value: number
    lesson_date: string
    subjects: Maybe<{ name: string }>
  }[]
  const att = (attRes.data ?? []) as unknown as {
    subject_id: string
    status: string
    lesson_date: string
    subjects: Maybe<{ name: string }>
  }[]

  const subjectName = new Map<string, string>()
  for (const g of grades) subjectName.set(g.subject_id, pickOne(g.subjects)?.name ?? '—')
  for (const a of att) if (!subjectName.has(a.subject_id)) subjectName.set(a.subject_id, pickOne(a.subjects)?.name ?? '—')

  const insights: Insight[] = []

  const gradesBySubject = new Map<string, GradeRow[]>()
  for (const g of grades) {
    const arr = gradesBySubject.get(g.subject_id) ?? []
    arr.push({ value: Number(g.value), lesson_date: g.lesson_date })
    gradesBySubject.set(g.subject_id, arr)
  }
  for (const [subjectId, rows] of gradesBySubject) {
    const fall = fallingAvg(rows)
    if (fall) {
      insights.push({
        key: `fall-${subjectId}`,
        text: `Средний балл по предмету «${subjectName.get(subjectId)}» снизился с ${fall.before} до ${fall.after}`,
        href: '/grades',
      })
    }
  }

  const attBySubject = new Map<string, AttRow[]>()
  for (const a of att) {
    const arr = attBySubject.get(a.subject_id) ?? []
    arr.push({ status: a.status, lesson_date: a.lesson_date })
    attBySubject.set(a.subject_id, arr)
  }
  for (const [subjectId, rows] of attBySubject) {
    const streak = absenceStreak(rows)
    if (streak >= ABSENCE_STREAK) {
      insights.push({
        key: `abs-${subjectId}`,
        text: `${streak} ${pluralize(streak, ['пропуск', 'пропуска', 'пропусков'])} подряд по предмету «${subjectName.get(subjectId)}»`,
        href: '/attendance',
      })
    }
  }

  return insights
}

export async function teacherInsights(supabase: SupaLike, teacherId: string): Promise<Insight[]> {
  const { data: assignments } = await supabase
    .from('teacher_subjects')
    .select('id, subject_id, group_id, subjects(name), groups(name)')
    .eq('teacher_id', teacherId)

  const assignList = (assignments ?? []) as unknown as {
    id: string
    subject_id: string
    group_id: string
    subjects: Maybe<{ name: string }>
    groups: Maybe<{ name: string }>
  }[]

  if (assignList.length === 0) return []

  const perAssignment = await Promise.all(
    assignList.map(async (a) => {
      const [studentsRes, gradesRes, attRes] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email').eq('role', 'student').eq('group_id', a.group_id),
        supabase.from('grades').select('student_id, value, lesson_date').eq('subject_id', a.subject_id).eq('group_id', a.group_id),
        supabase.from('attendance').select('student_id, status, lesson_date').eq('subject_id', a.subject_id).eq('group_id', a.group_id),
      ])

      const students = (studentsRes.data ?? []) as unknown as { id: string; full_name: string | null; email: string | null }[]
      const grades = (gradesRes.data ?? []) as unknown as { student_id: string; value: number; lesson_date: string }[]
      const att = (attRes.data ?? []) as unknown as { student_id: string; status: string; lesson_date: string }[]

      const subjectName = pickOne(a.subjects)?.name ?? '—'
      const groupName = pickOne(a.groups)?.name ?? '—'

      const list: Insight[] = []
      for (const s of students) {
        const name = s.full_name || s.email || '—'
        const myGrades = grades
          .filter((g) => g.student_id === s.id)
          .map((g) => ({ value: Number(g.value), lesson_date: g.lesson_date }))
        const myAtt = att
          .filter((r) => r.student_id === s.id)
          .map((r) => ({ status: r.status, lesson_date: r.lesson_date }))

        const fall = fallingAvg(myGrades)
        if (fall) {
          list.push({
            key: `t-fall-${a.id}-${s.id}`,
            text: `${name}: средний балл по «${subjectName}» (${groupName}) снизился с ${fall.before} до ${fall.after}`,
            href: `/grades?a=${a.id}`,
          })
        }

        const streak = absenceStreak(myAtt)
        if (streak >= ABSENCE_STREAK) {
          list.push({
            key: `t-abs-${a.id}-${s.id}`,
            text: `${name}: ${streak} ${pluralize(streak, ['пропуск', 'пропуска', 'пропусков'])} подряд по «${subjectName}» (${groupName})`,
            href: `/attendance?a=${a.id}`,
          })
        }
      }
      return list
    })
  )

  return perAssignment.flat().slice(0, 8)
}
