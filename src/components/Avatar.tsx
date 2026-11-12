import Image from 'next/image'
import OnlineDot from './OnlineDot'
import StoryRing from './stories/StoryRing'

const roleColors: Record<string, { bg: string; text: string }> = {
  admin: { bg: '#1C1B1A', text: '#fff' },
  teacher: { bg: '#FCE4E8', text: 'var(--color-primary)' },
  student: { bg: '#EFEDE8', text: '#4B4A47' },
  parent: { bg: 'var(--tint-amber)', text: '#B45309' },
  guard: { bg: 'var(--tint-blue)', text: '#1D4E89' },
  library: { bg: '#E0F2E9', text: '#0F6B4A' },
  director: { bg: '#3B0A14', text: '#FFD7DE' },
  deputy: { bg: '#E8EEFB', text: '#1E3A8A' },
  educator: { bg: '#FDF2E9', text: '#9A3412' },
  registrar: { bg: '#EEF6F3', text: '#0F5132' },
  smm: { bg: '#F3EEFF', text: '#6D28D9' },
  canteen: { bg: '#FEF3E2', text: '#9A5B13' },
}

export default function Avatar({
  name,
  role,
  size = 40,
  avatarUrl,
  userId,
}: {
  name: string
  role?: string
  size?: number
  avatarUrl?: string | null
  userId?: string
}) {
  const base = <AvatarBase name={name} role={role} size={size} avatarUrl={avatarUrl} />
  if (!userId) return base
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {base}
      {/* кольцо, если у человека есть сторис (нажатие открывает их) */}
      <StoryRing userId={userId} size={size} />
      <OnlineDot userId={userId} size={size} />
    </div>
  )
}

function AvatarBase({
  name,
  role,
  size,
  avatarUrl,
}: {
  name: string
  role?: string
  size: number
  avatarUrl?: string | null
}) {
  if (avatarUrl) {
    return (
      <div
        className="rounded-full overflow-hidden shrink-0 relative"
        style={{ width: size, height: size }}
      >
        <Image src={avatarUrl} alt={name} fill className="object-cover" sizes={`${size}px`} />
      </div>
    )
  }

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  const colors = roleColors[role || 'student'] || roleColors.student

  return (
    <div
      className="rounded-full flex items-center justify-center font-medium shrink-0"
      style={{ width: size, height: size, background: colors.bg, color: colors.text, fontSize: size * 0.38 }}
    >
      {initials || '?'}
    </div>
  )
}
