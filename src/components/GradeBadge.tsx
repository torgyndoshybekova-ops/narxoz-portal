export default function GradeBadge({ value, size = 'md' }: { value: number; size?: 'sm' | 'md' }) {
  let bg = '#EFEDE8'
  let color = '#4B4A47'

  if (value >= 80) {
    bg = '#E8F5EC'
    color = '#16803D'
  } else if (value >= 60) {
    bg = '#FEF3E2'
    color = '#B45309'
  } else {
    bg = '#FCE9E9'
    color = '#B91C2C'
  }

  const sizing = size === 'sm' ? 'min-w-[1.75rem] px-1.5 py-0.5 text-xs' : 'min-w-[2.25rem] px-2 py-1 text-sm'

  return (
    <span
      className={`inline-flex items-center justify-center rounded-md font-semibold ${sizing}`}
      style={{ background: bg, color }}
    >
      {value}
    </span>
  )
}
