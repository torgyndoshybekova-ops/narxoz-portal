'use client'

import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { privateChannel } from '@/lib/privateChannel'

// Один общий канал присутствия на всё приложение (переживает переходы между страницами).
let channel: RealtimeChannel | null = null
let handle: ReturnType<typeof privateChannel> | null = null
let me: string | null = null
let visible = true
let hiddenTimer: ReturnType<typeof setTimeout> | null = null
let online: Set<string> = new Set()
const subs = new Set<() => void>()
const IDLE_MS = 3 * 60 * 1000

function emit() {
  subs.forEach((f) => f())
}

function sync() {
  if (!channel) return
  const st = channel.presenceState() as Record<string, { uid?: string }[]>
  const next = new Set<string>()
  for (const k of Object.keys(st)) for (const m of st[k]) if (m.uid) next.add(m.uid)
  online = next
  emit()
}

function applyTrack(active: boolean) {
  if (!channel || !me) return
  if (visible && active) void channel.track({ uid: me })
  else void channel.untrack()
}

function onVisibility() {
  if (typeof document === 'undefined') return
  if (document.visibilityState === 'visible') {
    if (hiddenTimer) clearTimeout(hiddenTimer)
    hiddenTimer = null
    applyTrack(true)
  } else {
    hiddenTimer = setTimeout(() => applyTrack(false), IDLE_MS)
  }
}

export function startPresence(uid: string, show: boolean) {
  visible = show
  if (handle && me === uid) {
    applyTrack(true)
    return
  }
  stopPresence()
  me = uid
  const supabase = createClient()
  // закрытый канал: войти могут только вошедшие в портал (правила в realtime.messages)
  handle = privateChannel(
    supabase,
    'portal-presence',
    { presence: { key: uid } },
    (c) => c.on('presence', { event: 'sync' }, sync),
    (c) => {
      channel = c
      applyTrack(true)
    },
  )
  document.addEventListener('visibilitychange', onVisibility)
}

export function setPresenceVisible(v: boolean) {
  visible = v
  applyTrack(true)
}

export function stopPresence() {
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
  if (hiddenTimer) clearTimeout(hiddenTimer)
  hiddenTimer = null
  handle?.remove()
  handle = null
  channel = null
  me = null
  online = new Set()
  emit()
}

function subscribe(cb: () => void) {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}

export function useOnline(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => online.has(id),
    () => false,
  )
}

/** Сколько человек сейчас в сети (по общему каналу присутствия). */
export function useOnlineCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => online.size,
    () => 0,
  )
}
