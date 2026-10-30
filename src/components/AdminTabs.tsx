'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { LayoutDashboard, Layers, BookOpen, KeyRound, UserCog, CalendarDays, Inbox, ScrollText } from 'lucide-react'

const tabs = [
  { href: '/admin', label: 'Обзор', icon: LayoutDashboard },
  { href: '/admin/groups', label: 'Группы', icon: Layers },
  { href: '/admin/subjects', label: 'Предметы', icon: BookOpen },
  { href: '/admin/invites', label: 'Коды приглашений', icon: KeyRound },
  { href: '/admin/teachers', label: 'Назначения', icon: UserCog },
  { href: '/admin/schedule', label: 'Расписание', icon: CalendarDays },
  { href: '/admin/requests', label: 'Заявки', icon: Inbox },
  { href: '/admin/log', label: 'Журнал', icon: ScrollText },
]

export default function AdminTabs() {
  const pathname = usePathname()
  const refs = useRef<Record<string, HTMLAnchorElement | null>>({})
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null)

  const activeHref =
    tabs.find((t) => (t.href === '/admin' ? pathname === t.href : pathname.startsWith(t.href)))?.href ?? null

  useEffect(() => {
    function measure() {
      const el = activeHref ? refs.current[activeHref] : null
      if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth })
      else setInd(null)
    }
    measure()
    const el = activeHref ? refs.current[activeHref] : null
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [activeHref])

  return (
    <div
      className="relative flex gap-1 overflow-x-auto border-b px-4 sm:px-8"
      style={{ borderColor: 'var(--color-border)' }}
    >
      {tabs.map((tab) => {
        const isActive = tab.href === activeHref
        const Icon = tab.icon
        return (
          <Link
            key={tab.href}
            href={tab.href}
            ref={(el) => {
              refs.current[tab.href] = el
            }}
            className="relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-3 text-sm font-medium transition-colors hover:text-[var(--color-primary)]"
            style={{ color: isActive ? 'var(--color-primary)' : '#8A8681' }}
          >
            <Icon size={15} />
            {tab.label}
            {isActive && !ind && (
              <span
                className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                style={{ background: 'var(--color-primary)' }}
              />
            )}
          </Link>
        )
      })}
      {ind && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0 h-0.5 rounded-full"
          style={{
            left: ind.left,
            width: ind.width,
            background: 'var(--color-primary)',
            transition: 'left 0.35s cubic-bezier(0.4,0,0.2,1), width 0.35s cubic-bezier(0.4,0,0.2,1)',
          }}
        />
      )}
    </div>
  )
}
