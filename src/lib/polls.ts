// Опрос в чате — обычное сообщение с токеном [[poll:<uuid>]] (как мероприятия в src/lib/events.ts).
// Сами вопрос, варианты и голоса лежат в таблицах polls / poll_votes (миграция 20261110000002_polls).
const RE = /\[\[poll:([0-9a-f-]{36})\]\]/i

export function pollToken(id: string, question: string) {
  return `📊 ${question.trim()} [[poll:${id}]]`
}

export function parsePollMessage(content: string | null | undefined) {
  if (!content) return null
  const m = content.match(RE)
  return m ? { id: m[1] } : null
}

export type PollRow = {
  id: string
  question: string
  options: string[]
  multi: boolean
  closed_at: string | null
  created_by: string
}
export type PollVote = { user_id: string; option_idx: number }
