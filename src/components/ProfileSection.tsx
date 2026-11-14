'use client'

import { useEffect, useId, useSyncExternalStore } from 'react'
import { ChevronDown, Palette, Bell, ShieldCheck, Eye } from 'lucide-react'

// Сворачиваемый раздел профиля: заголовок-кнопка, а под ним — обычные карточки настроек.
// Раскрывается плавно (grid-template-rows 0fr → 1fr). Какие разделы открыты — помним на этом устройстве.
// Ссылка с якорем (/profile#security, #robot-style, #telegram) сама открывает нужный раздел и прокручивает к нему.

const ICONS = { palette: Palette, bell: Bell, shield: ShieldCheck, eye: Eye }
const KEY = 'profile-open'
const EVT = 'profile-open-change'

function readOpen(): string {
  try {
    return localStorage.getItem(KEY) || ''
  } catch {
    return ''
  }
}
const readHash = () => window.location.hash.slice(1)

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb)
  window.addEventListener('hashchange', cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVT, cb)
    window.removeEventListener('hashchange', cb)
    window.removeEventListener('storage', cb)
  }
}

export default function ProfileSection({
  id,
  title,
  hint,
  icon,
  anchors = [],
  defaultOpen = false,
  children,
}: {
  id: string
  title: string
  hint: string
  icon: keyof typeof ICONS
  anchors?: string[]
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const Icon = ICONS[icon]
  const panelId = useId()
  const saved = useSyncExternalStore(subscribe, readOpen, () => '')
  const hash = useSyncExternalStore(subscribe, readHash, () => '')
  const list = saved.split(',').filter(Boolean)
  const byHash = anchors.includes(hash)
  const open = byHash || list.includes(id) || (defaultOpen && !list.includes(`-${id}`))

  // открыли по ссылке с якорем — прокрутить к карточке, когда раздел раскроется
  useEffect(() => {
    if (!byHash) return
    const tm = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 380)
    return () => clearTimeout(tm)
  }, [byHash, hash])

  function toggle() {
    // «-id» — раздел, открытый по умолчанию, который закрыли вручную
    const rest = list.filter((x) => x !== id && x !== `-${id}`)
    const next = open ? (defaultOpen ? [...rest, `-${id}`] : rest) : [...rest, id]
    try {
      localStorage.setItem(KEY, next.join(','))
    } catch {}
    // закрыли раздел, открытый по якорю — убираем якорь, иначе он не даст закрыть
    if (open && byHash) history.replaceState(null, '', window.location.pathname + window.location.search)
    window.dispatchEvent(new Event(EVT))
  }

  return (
    <section className="psec" data-open={open || undefined}>
      <button type="button" className="psec-head" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span className="psec-icon">
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium">{title}</span>
          <span className="block text-xs leading-snug text-gray-500">{hint}</span>
        </span>
        <ChevronDown size={18} className="psec-chev" aria-hidden />
      </button>
      <div id={panelId} className="psec-body" inert={!open}>
        <div className="psec-inner">
          <div className="space-y-4 pt-4">{children}</div>
        </div>
      </div>
    </section>
  )
}
