import { BookMarked } from 'lucide-react'
import Shelf from './Shelf'

export type HeroStat = { value: number; label: string; tone?: 'red' | 'amber' | 'blue' | 'green' | 'ink' }

// Шапка библиотеки: заголовок, анимированная полка, счётчики (числа «набегают» от нуля).
export default function LibraryHero({ kicker, title, subtitle, stats }: { kicker: string; title: string; subtitle: string; stats: HeroStat[] }) {
  return (
    <section className="lib-hero mb-8">
      <div className="relative z-[1] flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="lib-kicker"><BookMarked size={14} /> {kicker}</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-3xl" style={{ fontFamily: 'var(--font-display)', color: 'var(--color-ink)' }}>{title}</h1>
          <p className="mt-1 max-w-md text-sm opacity-70">{subtitle}</p>
        </div>
        <div className="hidden sm:block"><Shelf /></div>
      </div>
      <div className="relative z-[1] mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        {stats.map((s, i) => (
          <div key={s.label} className={`lib-stat is-${s.tone ?? 'ink'}`} style={{ ['--i' as string]: i }}>
            <span className="lib-count" style={{ ['--to' as string]: s.value }} aria-label={String(s.value)} />
            <span className="mt-0.5 block text-[11px] font-semibold leading-tight opacity-75 sm:text-xs">{s.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
