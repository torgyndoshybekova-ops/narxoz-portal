import { PRAISE_TYPES, type PraiseKind } from '@/lib/praises'
import { fmtDateTime } from '@/lib/guardTime'

export default function PraiseCard({
  kind,
  comment,
  senderName,
  createdAt,
  index = 0,
}: {
  kind: string
  comment: string | null
  senderName: string
  createdAt: string
  index?: number
}) {
  const type = PRAISE_TYPES[kind as PraiseKind] ?? PRAISE_TYPES.excellent_work
  const Icon = type.Icon

  return (
    <div
      className="praise-pop flex items-start gap-3 rounded-xl border p-4"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', ['--d' as string]: `${index * 90}ms` }}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: type.bg, color: type.color }}
      >
        <Icon size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{type.label}</p>
        {comment && <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-600">{comment}</p>}
        <p className="mt-1 text-xs text-gray-400">
          {senderName} · {fmtDateTime(createdAt)}
        </p>
      </div>
    </div>
  )
}
