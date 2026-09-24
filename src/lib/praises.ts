import { Trophy, Star, Flame, TrendingUp, HeartHandshake, Target, type LucideIcon } from 'lucide-react'

export type PraiseKind =
  | 'great_week'
  | 'excellent_work'
  | 'keep_it_up'
  | 'visible_progress'
  | 'team_player'
  | 'perfect_focus'

export const PRAISE_TYPES: Record<PraiseKind, { label: string; Icon: LucideIcon; bg: string; color: string }> = {
  great_week: { label: 'Молодец на этой неделе', Icon: Trophy, bg: 'var(--tint-amber)', color: '#B45309' },
  excellent_work: { label: 'Отличная работа', Icon: Star, bg: 'var(--tint-green)', color: '#15803D' },
  keep_it_up: { label: 'Так держать', Icon: Flame, bg: 'var(--tint-red)', color: 'var(--color-primary)' },
  visible_progress: { label: 'Заметный прогресс', Icon: TrendingUp, bg: 'var(--tint-blue)', color: '#1D4E89' },
  team_player: { label: 'Помощь одногруппникам', Icon: HeartHandshake, bg: 'var(--tint-green)', color: '#15803D' },
  perfect_focus: { label: 'Полная концентрация на паре', Icon: Target, bg: 'var(--tint-amber)', color: '#B45309' },
}
