import { Trophy, Medal, Lock } from 'lucide-react'
import { ACHIEVEMENTS, type AchievementStats } from '@/lib/eventKinds'
import type { TFn } from '@/lib/i18n/dict'

export type GroupRow = { group_id: string; name: string; points: number; events: number; active: number; students: number }

// Рейтинг групп за период и значки достижений текущего пользователя.
export default function Leaderboard({ rows, myGroupId, days, stats, t }: { rows: GroupRow[]; myGroupId: string | null; days: number; stats: AchievementStats | null; t: TFn }) {
  const top = rows.filter((r) => r.points > 0 || r.events > 0)
  const max = Math.max(1, ...top.map((r) => r.points))
  const podium = top.slice(0, 3)
  const order = [1, 0, 2] // 2-е, 1-е, 3-е место — как на пьедестале
  const mine = rows.findIndex((r) => r.group_id === myGroupId)
  const earned = stats ? ACHIEVEMENTS.filter((a) => a.value(stats) >= a.goal).length : 0

  return (
    <div className="space-y-6">
      {stats && (
        <section className="ev-in rounded-2xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
          <div className="mb-3 flex items-end justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Medal size={18} className="text-amber-500" /> {t('ev2.my_badges')}</h2>
            <span className="text-xs font-semibold text-gray-500">{t('ev2.badges_n', { a: earned, b: ACHIEVEMENTS.length })}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ACHIEVEMENTS.map((a, i) => {
              const v = a.value(stats)
              const ok = v >= a.goal
              return (
                <div key={a.id} className={`ev-badge ${ok ? 'is-on' : ''}`} style={{ ['--i' as string]: i }} title={t(a.desc)}>
                  <span className="ev-badge-icon">{ok ? a.emoji : <Lock size={18} />}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold leading-tight">{t(a.title)}</span>
                    <span className="block truncate text-[11px] opacity-60">{ok ? t(a.desc) : t('ev2.progress', { a: Math.min(v, a.goal), b: a.goal })}</span>
                  </span>
                  {!ok && <span className="ev-badge-bar"><span style={{ width: `${Math.min(100, (v / a.goal) * 100)}%` }} /></span>}
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Trophy size={18} className="text-amber-500" /> {t('ev2.groups_rating', { n: days })}</h2>
        {podium.length > 0 ? (
          <div className="ev-podium mb-4">
            {order.map((idx) => {
              const r = podium[idx]
              if (!r) return <div key={idx} />
              return (
                <div key={r.group_id} className={`ev-step is-${idx + 1}`} style={{ ['--i' as string]: idx }}>
                  <span className="text-2xl">{['🥇', '🥈', '🥉'][idx]}</span>
                  <span className="font-display text-lg font-bold">{r.name}</span>
                  <span className="text-xs font-semibold opacity-75">{t('ev2.pts', { n: r.points })}</span>
                  <span className="ev-step-block" />
                </div>
              )
            })}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>{t('ev2.rating_empty')}</p>
        )}
        <div className="space-y-1.5">
          {rows.map((r, i) => {
            const me = r.group_id === myGroupId
            return (
              <div key={r.group_id} className="ev-in flex items-center gap-3 rounded-xl border px-3 py-2.5"
                style={{ borderColor: me ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-surface)', ['--i' as string]: Math.min(i, 12) }}>
                <span className="w-6 text-center text-sm font-bold text-gray-400">{i + 1}</span>
                <span className="w-20 shrink-0 truncate font-semibold">{r.name}</span>
                <span className="ev-lb-bar flex-1"><span style={{ width: `${(r.points / max) * 100}%`, background: me ? 'var(--color-primary)' : '#f59e0b' }} /></span>
                <span className="w-16 shrink-0 text-right text-sm font-bold tabular-nums">{r.points}</span>
                <span className="hidden w-28 shrink-0 text-right text-xs text-gray-500 sm:block">{t('ev2.active_of', { a: r.active, b: r.students })}</span>
              </div>
            )
          })}
        </div>
        {mine >= 0 && <p className="mt-3 text-sm text-gray-500">{t('ev2.my_place', { n: mine + 1, total: rows.length })}</p>}
        <p className="mt-1 text-xs text-gray-400">{t('ev2.rating_hint')}</p>
      </section>
    </div>
  )
}
