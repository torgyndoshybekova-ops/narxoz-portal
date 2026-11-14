'use client'

import { useSyncExternalStore } from 'react'

// Внешний вид робота: шапка, очки, аксессуар на шее и цвет подсветки.
// Хранится только на этом устройстве (localStorage) — это украшение, в базу не пишем.
// Все роботы на странице (гуляющий, обиженный, праздник серии) подхватывают изменение сразу.

export const HATS = ['none', 'grad', 'beanie', 'cap', 'crown', 'party'] as const
export const GLASSES = ['none', 'sun', 'round'] as const
export const NECKS = ['none', 'bow', 'scarf'] as const
export const COLORS = ['red', 'blue', 'green', 'violet', 'gold'] as const

export type RoboSkin = {
  hat: (typeof HATS)[number]
  glasses: (typeof GLASSES)[number]
  neck: (typeof NECKS)[number]
  color: (typeof COLORS)[number]
}

export const DEFAULT_SKIN: RoboSkin = { hat: 'none', glasses: 'none', neck: 'none', color: 'red' }

// светлый тон / основной / тёмный (руки и уши)
export const PALETTE: Record<RoboSkin['color'], [string, string, string, string]> = {
  red: ['#FF6B81', '#E11D48', '#C41230', '#A30F27'],
  blue: ['#7CC4FF', '#2563EB', '#1D4ED8', '#1E3A8A'],
  green: ['#6EE7A8', '#16A34A', '#15803D', '#166534'],
  violet: ['#C4A5FF', '#7C3AED', '#6D28D9', '#4C1D95'],
  gold: ['#FDE68A', '#F59E0B', '#D97706', '#B45309'],
}

const KEY = 'robo-skin'
const EVT = 'robo-skin-change'

function pick<T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T[number]) : d
}

let cacheRaw: string | null | undefined
let cacheVal: RoboSkin = DEFAULT_SKIN

function read(): RoboSkin {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return DEFAULT_SKIN
  }
  if (raw === cacheRaw) return cacheVal // тот же объект — иначе useSyncExternalStore зациклится
  cacheRaw = raw
  try {
    const o = raw ? (JSON.parse(raw) as Partial<RoboSkin>) : {}
    cacheVal = {
      hat: pick(HATS, o.hat, 'none'),
      glasses: pick(GLASSES, o.glasses, 'none'),
      neck: pick(NECKS, o.neck, 'none'),
      color: pick(COLORS, o.color, 'red'),
    }
  } catch {
    cacheVal = DEFAULT_SKIN
  }
  return cacheVal
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb()
  window.addEventListener(EVT, cb)
  window.addEventListener('storage', onStorage) // другая вкладка
  return () => {
    window.removeEventListener(EVT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

export function useRoboSkin(): RoboSkin {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_SKIN)
}

export function saveRoboSkin(next: RoboSkin) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
  window.dispatchEvent(new CustomEvent(EVT, { detail: next }))
}
