import type { Key } from '@/lib/i18n/dict'
import { Trophy, Star, Flame, TrendingUp, HeartHandshake, Target, type LucideIcon } from 'lucide-react'

export type PraiseKind =
  | 'great_week'
  | 'excellent_work'
  | 'keep_it_up'
  | 'visible_progress'
  | 'team_player'
  | 'perfect_focus'

export const PRAISE_TYPES: Record<PraiseKind, { label: Key; Icon: LucideIcon; bg: string; color: string }> = {
  great_week: { label: 'pr.great_week', Icon: Trophy, bg: 'var(--tint-amber)', color: '#B45309' },
  excellent_work: { label: 'pr.excellent_work', Icon: Star, bg: 'var(--tint-green)', color: '#15803D' },
  keep_it_up: { label: 'pr.keep_it_up', Icon: Flame, bg: 'var(--tint-red)', color: 'var(--color-primary)' },
  visible_progress: { label: 'pr.visible_progress', Icon: TrendingUp, bg: 'var(--tint-blue)', color: '#1D4E89' },
  team_player: { label: 'pr.team_player', Icon: HeartHandshake, bg: 'var(--tint-green)', color: '#15803D' },
  perfect_focus: { label: 'pr.perfect_focus', Icon: Target, bg: 'var(--tint-amber)', color: '#B45309' },
}
