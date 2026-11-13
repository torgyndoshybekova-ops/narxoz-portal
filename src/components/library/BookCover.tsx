import { safeHttpUrl } from '@/lib/safePath'
// Обложка книги. Если картинки нет — рисуем «настоящий» переплёт: цвет из названия,
// корешок, тиснение и золотая полоска. Чистый компонент — работает и на сервере, и в браузере.

const CLOTH = [
  ['#7f1d1d', '#b91c1c'], ['#1e3a8a', '#2563eb'], ['#14532d', '#15803d'], ['#581c87', '#7e22ce'],
  ['#134e4a', '#0f766e'], ['#78350f', '#b45309'], ['#1e293b', '#475569'], ['#831843', '#be185d'],
] as const

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function clothOf(title: string) {
  return CLOTH[hash(title) % CLOTH.length]
}

const SIZE = {
  sm: { box: 'h-14 w-10', title: 'text-[6px]', author: 'hidden', pad: 'p-1' },
  md: { box: 'h-24 w-[68px]', title: 'text-[8.5px]', author: 'text-[6.5px]', pad: 'p-1.5' },
  lg: { box: 'h-32 w-[92px]', title: 'text-[11px]', author: 'text-[8px]', pad: 'p-2' },
} as const

export default function BookCover({ title, author, coverUrl, size = 'md', className = '' }: {
  title: string; author?: string | null; coverUrl?: string | null; size?: keyof typeof SIZE; className?: string
}) {
  const s = SIZE[size]
  const [a, b] = clothOf(title)
  const src = safeHttpUrl(coverUrl)
  return (
    <div className={`lib-cover relative shrink-0 overflow-hidden rounded-[3px_6px_6px_3px] ${s.box} ${className}`} aria-hidden="true"
      style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className={`absolute inset-0 flex flex-col justify-between pl-[18%] ${s.pad}`}>
          <span className="lib-cover-rule" />
          <span className={`line-clamp-3 font-bold uppercase leading-tight tracking-wide text-white ${s.title}`} style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>{title}</span>
          <span className={`truncate text-white/75 ${s.author}`}>{author || ''}</span>
        </div>
      )}
      {/* корешок и блик — объём переплёта */}
      <span className="lib-cover-spine" />
      <span className="lib-cover-shine" />
    </div>
  )
}
