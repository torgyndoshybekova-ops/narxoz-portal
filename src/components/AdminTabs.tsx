'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useI18n } from '@/lib/i18n/client'
import { useEffect, useRef, useState } from 'react'
import { LayoutDashboard, Layers, BookOpen, KeyRound, UserCog, CalendarDays, Inbox, ScrollText, ShieldCheck, Bug } from 'lucide-react'
import type { TFn } from '@/lib/i18n/dict'

const tabs = (t: TFn) => [
  { href: '/admin', label: t('adm.89'), icon: LayoutDashboard },
  { href: '/admin/groups', label: t('adm.20'), icon: Layers },
  { href: '/admin/subjects', label: t('adm.21'), icon: BookOpen },
  { href: '/admin/invites', label: t('adm.48'), icon: KeyRound },
  { href: '/admin/teachers', label: t('adm.23'), icon: UserCog },
  { href: '/admin/schedule', label: t('sched.15'), icon: CalendarDays },
  { href: '/admin/requests', label: t('adm.90'), icon: Inbox },
  { href: '/admin/log', label: t('grades.20'), icon: ScrollText },
  { href: '/admin/security', label: t('mfa.adm_tab'), icon: ShieldCheck },
  { href: '/admin/feedback', label: t('rp.adm_tab'), icon: Bug },
]

const ROLE_TABS: Record<string, string[]> = {
  deputy: ['/admin/groups', '/admin/subjects', '/admin/teachers', '/admin/schedule'],
  registrar: ['/admin/invites', '/admin/groups', '/admin/requests'],
}
const visibleFor = (role: string) => (t: TFn) => tabs(t).filter((x) => !ROLE_TABS[role] || ROLE_TABS[role].includes(x.href))


export default function AdminTabs({ role = 'admin' }: { role?: string }) {
  const { t } = useI18n()
  const visible = visibleFor(role)
  const pathname = usePathname()
  const refs = useRef<Record<string, HTMLAnchorElement | null>>({})
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null)

  const activeHref =
    visible(t).find((x) => (x.href === '/admin' ? pathname === x.href : pathname.startsWith(x.href)))?.href ?? null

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
      {visible(t).map((tab) => {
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
