import Link from 'next/link'
import { List, Table2 } from 'lucide-react'

export default function ScheduleViewSwitch({ active }: { active: 'list' | 'table' }) {
  const items = [
    { k: 'list', href: '/schedule', label: 'Список', Icon: List },
    { k: 'table', href: '/schedule/week', label: 'Таблица', Icon: Table2 },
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
