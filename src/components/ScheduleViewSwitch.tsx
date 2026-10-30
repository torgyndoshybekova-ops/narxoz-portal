import Link from 'next/link'
import { List, Table2 } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

export default async function ScheduleViewSwitch({ active }: { active: 'list' | 'table' }) {
  const { t } = await getI18n()
  const items = [
    { k: 'list', href: '/schedule', label: t('sched.54'), Icon: List },
    { k: 'table', href: '/schedule/week', label: t('sched.55'), Icon: Table2 },
  ] as const

  return (
    <div
      className="inline-flex rounded-lg border p-0.5"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      {items.map(({ k, href, label, Icon }) => (
        <Link
          key={k}
          href={href}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-sm font-medium"
          style={
            active === k
              ? { background: 'var(--color-primary)', color: '#fff' }
              : { color: 'var(--color-ink)' }
          }
        >
          <Icon size={14} />
          {label}
        </Link>
      ))}
    </div>
  )
}
