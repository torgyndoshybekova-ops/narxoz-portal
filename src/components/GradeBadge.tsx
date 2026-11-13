// Оценка: цвет — уровень (зелёный ≥80, жёлтый ≥60, красный ниже). Тип — маленькая метка-буква в углу.
export function KindTag({ label, title, inline = false }: { label: string; title?: string; inline?: boolean }) {
  return (
    <span
      title={title}
      className={`${inline ? '' : 'absolute -right-1.5 -top-1.5'} rounded px-1 text-[9px] font-bold leading-[14px]`}
      style={{ background: '#3F3D3A', color: '#fff' }}
    >
      {label}
    </span>
  )
}

export default function GradeBadge({ value, size = 'md', tag, tagTitle }: { value: number; size?: 'sm' | 'md'; tag?: string; tagTitle?: string }) {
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
    <span className="relative inline-flex" title={tagTitle}>
      <span
        className={`inline-flex items-center justify-center rounded-md font-semibold ${sizing}`}
        style={{ background: bg, color }}
      >
        {value}
      </span>
      {tag && <KindTag label={tag} />}
    </span>
  )
}
