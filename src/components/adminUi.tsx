import type { CSSProperties, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cardStyle } from '@/components/adminStyles'
import type { TFn } from '@/lib/i18n/dict'

export type One<T> = T | T[] | null | undefined

export function one<T>(x: One<T>): T | null {
  if (Array.isArray(x)) return x[0] ?? null
  return x ?? null
}

export function anim(ms: number): CSSProperties {
  return { '--d': `${ms}ms` } as CSSProperties
}

export function stagger(i: number, base = 0, step = 45, max = 500): CSSProperties {
  return anim(base + Math.min(i * step, max))
}

export function plural(n: number, forms: [string, string, string]) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return forms[0]
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1]
  return forms[2]
}

export const ROLE_TONE = (t: TFn): Record<string, { label: string; bg: string; fg: string }> => ({
  student: { label: t('grades.95'), bg: 'var(--tint-green)', fg: '#15803D' },
  teacher: { label: t('grades.18'), bg: 'var(--tint-red)', fg: 'var(--color-primary)' },
  parent: { label: t('adm.2'), bg: 'var(--tint-amber)', fg: '#B45309' },
  guard: { label: t('adm.3'), bg: 'var(--tint-blue)', fg: '#1D4E89' },
  library: { label: t('adm.4'), bg: 'var(--tint-green)', fg: '#0F6B4A' },
  admin: { label: t('adm.1'), bg: 'var(--tint-neutral)', fg: 'var(--color-ink)' },
  director: { label: t('role.director'), bg: 'var(--tint-red)', fg: 'var(--color-primary)' },
  deputy: { label: t('role.deputy'), bg: 'var(--tint-blue)', fg: '#1E3A8A' },
  educator: { label: t('role.educator'), bg: 'var(--tint-amber)', fg: '#9A3412' },
  registrar: { label: t('role.registrar'), bg: 'var(--tint-green)', fg: '#0F5132' },
  canteen: { label: t('role.canteen'), bg: 'var(--tint-amber)', fg: '#9A5B13' },
  smm: { label: t('role.smm'), bg: 'var(--tint-blue)', fg: '#6D28D9' },
  nurse: { label: t('role.nurse'), bg: 'var(--tint-red)', fg: '#B91C1C' },
  psychologist: { label: t('role.psychologist'), bg: 'var(--tint-blue)', fg: '#0E7490' },
  social_ped: { label: t('role.social_ped'), bg: 'var(--tint-green)', fg: '#15803D' },
  tech: { label: t('role.tech'), bg: 'var(--tint-blue)', fg: '#2563EB' },
  janitor: { label: t('role.janitor'), bg: 'var(--tint-blue)', fg: '#0E7490' },
})

export function PageIntro({
  icon: Icon,
  title,
  hint,
  right,
}: {
  icon: LucideIcon
  title: string
  hint?: string
  right?: ReactNode
}) {
  return (
    <div className="admin-rise mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
        >
          <Icon size={20} />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
            {title}
          </h2>
          {hint && <p className="text-xs text-gray-500 sm:text-sm">{hint}</p>}
        </div>
      </div>
      {right}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div
      className="admin-rise rounded-xl border p-8 text-center text-sm text-gray-500"
      style={{ ...cardStyle, ...anim(120) }}
    >
      {children}
    </div>
  )
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      className="admin-rise mb-4 rounded-xl px-4 py-3 text-sm"
      style={{ background: 'var(--tint-amber)', color: '#B45309' }}
    >
      {children}
    </div>
  )
}
