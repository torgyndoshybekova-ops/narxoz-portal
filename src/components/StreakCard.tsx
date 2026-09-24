import { Flame } from 'lucide-react'

export default function StreakCard({ streak, longest }: { streak: number; longest: number }) {
  return (
    <div
      className="rounded-md border p-5 flex items-center gap-4"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <div
        className="streak-badge w-16 h-16 rounded-full flex items-center justify-center shrink-0 font-display font-bold text-2xl"
        style={{ background: 'var(--color-primary)', color: '#fff' }}
      >
        <span className="streak-x">X</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-1.5 font-display text-xl font-bold">
          {streak}
          <Flame size={18} style={{ color: 'var(--color-primary)' }} />
          <span className="text-sm font-medium text-gray-500 font-sans">
            {streak === 1 ? 'день подряд' : streak >= 2 && streak <= 4 ? 'дня подряд' : 'дней подряд'}
          </span>
        </p>
        <p className="text-xs text-gray-500 mt-0.5">
          {streak === 0 ? 'Заходите каждый день, чтобы начать серию' : `Рекорд: ${longest} ${longest === 1 ? 'день' : longest >= 2 && longest <= 4 ? 'дня' : 'дней'}`}
        </p>
      </div>
    </div>
  )
}
