// Типы и преобразования сохранённых уроков ИИ-учителя (общие для сервера и клиента).
export type LessonStep = { title: string; explain: string; example: string; question: string; options: string[]; correct: number; why: string }
export type StoredStep = LessonStep & { picked: number | null }

/** Шаг для клиента: правильный ответ и пояснение видны только после ответа. */
export type PublicStep = Omit<LessonStep, 'correct' | 'why'> & { picked: number | null; correct?: number; why?: string }

export type LessonRow = {
  id: string
  user_id: string
  assignment_id: string | null
  subject: string
  topic: string
  plan: string[]
  steps: StoredStep[]
  current: number
  score: number
  mistakes: string[]
  done: boolean
  created_at: string
  updated_at: string
  finished_at: string | null
}

export type PublicLesson = Omit<LessonRow, 'steps' | 'mistakes'> & { steps: PublicStep[] }

export function publicStep(s: StoredStep): PublicStep {
  const { correct, why, ...rest } = s
  return s.picked === null || s.picked === undefined ? { ...rest, picked: null } : { ...rest, picked: s.picked, correct, why }
}

export function publicLesson(r: LessonRow): PublicLesson {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { mistakes, ...rest } = r
  return { ...rest, steps: (r.steps || []).map(publicStep) }
}

/** Краткая строка урока для списков (без содержимого шагов). */
export type LessonSummary = Pick<LessonRow, 'id' | 'assignment_id' | 'subject' | 'topic' | 'current' | 'score' | 'done' | 'updated_at'> & { total: number }
export const LESSON_SUMMARY_COLS = 'id, assignment_id, subject, topic, current, score, done, updated_at, plan'
export function toSummary(r: { id: string; assignment_id: string | null; subject: string; topic: string; current: number; score: number; done: boolean; updated_at: string; plan: unknown }): LessonSummary {
  return { id: r.id, assignment_id: r.assignment_id, subject: r.subject, topic: r.topic, current: r.current, score: r.score, done: r.done, updated_at: r.updated_at, total: Array.isArray(r.plan) ? r.plan.length : 5 }
}

export type Assignment = {
  id: string
  teacher_id: string
  teacher_name: string
  group_id: string
  group_name: string
  subject: string
  topic: string
  note: string | null
  due_at: string | null
  created_at: string
}
