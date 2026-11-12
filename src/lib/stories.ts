'use client'

// Сторис: общий для всего приложения список «у кого сейчас есть сторис и смотрел ли я их».
// Нужен кольцу у аватара (чаты, контакты) и ленте в «Мероприятиях». Один запрос + Realtime на всё приложение.
import { useSyncExternalStore } from 'react'
import { createClient } from '@/lib/supabase/client'

export type StoryBg = 'red' | 'sunset' | 'ocean' | 'forest' | 'violet' | 'night'
export const STORY_BGS: Record<StoryBg, string> = {
  red: 'linear-gradient(135deg, #C8323B, #7A0F1C)',
  sunset: 'linear-gradient(135deg, #F59E0B, #DB2777)',
  ocean: 'linear-gradient(135deg, #0EA5E9, #1E3A8A)',
  forest: 'linear-gradient(135deg, #22C55E, #065F46)',
  violet: 'linear-gradient(135deg, #A855F7, #4C1D95)',
  night: 'linear-gradient(135deg, #334155, #0F172A)',
}
export const STORY_EMOJI = ['❤️', '🔥', '👏', '😂', '😮', '🎉'] as const
export const RING_UNSEEN = 'conic-gradient(from 210deg, #F59E0B, #EF4444, #D946EF, #F59E0B)'

type Active = { id: string; author_id: string; created_at: string }
export type RingState = 'unseen' | 'seen'

let started = false
let me: string | null = null
let active: Active[] = []
let seen = new Set<string>()
let snapshot = new Map<string, RingState>()
const subs = new Set<() => void>()

function emit() {
  subs.forEach((f) => f())
}

function recompute() {
  const m = new Map<string, RingState>()
  for (const s of active) {
    const st: RingState = s.author_id === me || seen.has(s.id) ? 'seen' : 'unseen'
    if (m.get(s.author_id) !== 'unseen') m.set(s.author_id, st)
  }
  snapshot = m
  emit()
}

async function load() {
  const sb = createClient()
  const { data: { user } } = await sb.auth.getUser()
  me = user?.id ?? null
  if (!me) return
  const { data } = await sb.from('stories').select('id, author_id, created_at').gt('expires_at', new Date().toISOString()).order('created_at')
  active = (data || []) as Active[]
  if (active.length) {
    const { data: v } = await sb.from('story_views').select('story_id').eq('viewer_id', me).in('story_id', active.map((s) => s.id))
    seen = new Set((v || []).map((x) => x.story_id as string))
  }
  recompute()
}

function ensure() {
  if (started || typeof window === 'undefined') return
  started = true
  void load()
  const sb = createClient()
  sb.channel('stories-live').on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => void load()).subscribe()
  // сторис истекают через 24 часа — раз в 5 минут перечитываем список
  setInterval(() => void load(), 5 * 60_000)
}

function subscribe(f: () => void) {
  ensure()
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

/** состояние кольца у аватара: null — сторис нет */
export function useStoryRing(userId?: string | null): RingState | null {
  return useSyncExternalStore(subscribe, () => (userId ? snapshot.get(userId) ?? null : null), () => null)
}
/** все авторы с активными сторис (для ленты) */
export function useStoryAuthors(): Map<string, RingState> {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot)
}
export function markStorySeen(id: string) {
  if (seen.has(id)) return
  seen.add(id)
  recompute()
}
export function reloadStories() {
  void load()
}

/** открыть просмотр: по очереди авторы из списка, начиная с start */
export function openStories(authors: string[], start: string) {
  window.dispatchEvent(new CustomEvent('nx-open-stories', { detail: { authors, start } }))
}
