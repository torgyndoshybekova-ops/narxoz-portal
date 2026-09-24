import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import type { Insight } from '@/lib/insights'

export default function InsightList({ insights, title }: { insights: Insight[]; title: string }) {
  if (insights.length === 0) return null

  return (
    <div>
      <h2 className="mb-3 flex items-center gap-2 font-medium">
        <AlertTriangle size={16} style={{ color: '#B45309' }} />
        {title}
      </h2>
      <div className="flex flex-col gap-2">
        {insights.map((ins) => (
          <div
            key={ins.key}
            className="flex items-start gap-3 rounded-md border p-3.5"
            style={{ borderColor: 'var(--color-border)', borderLeft: '3px solid #B45309', background: 'var(--color-surface)' }}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm text-gray-700">{ins.text}</p>
              {ins.href && (
                <Link href={ins.href} className="text-xs font-medium" style={{ color: 'var(--color-primary)' }}>
                  Подробнее →
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
