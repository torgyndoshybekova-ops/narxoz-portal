import type { Lang } from '@/lib/i18n/dict'
import { loc } from '@/lib/i18n/units'
// Мероприятие в чате — обычное сообщение с токеном [[event:<uuid>]].
const RE = /\[\[event:([0-9a-f-]{36})\]\]/i

export function eventToken(id: string) {
  return `📅 Мероприятие [[event:${id}]]`
}

export function parseEventMessage(content: string | null | undefined) {
  if (!content) return null
  const m = content.match(RE)
  if (!m) return null
  return { id: m[1], text: content.replace(RE, '').replace('📅 Мероприятие', '').trim() }
}

export type EventRow = {
  id: string
  title: string
  description: string | null
  location: string | null
  starts_at: string
  emoji: string
  created_by: string
  community_id?: string | null
  images?: string[]
  pinned?: boolean
  pinned_at?: string | null
  communities?: { id?: string; name: string; emoji: string; color: string } | { name: string; emoji: string; color: string }[] | null
  profiles?: { full_name: string | null } | { full_name: string | null }[] | null
}

export function fmtEventDate(iso: string, lang: Lang = 'ru') {
  return new Date(iso).toLocaleString(loc(lang), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
}
