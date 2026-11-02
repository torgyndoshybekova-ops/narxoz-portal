import type { Key } from '@/lib/i18n/dict'

// Типы мероприятий: цвет, значок и подпись — одинаковые в ленте, форме и на афишах.
export const EVENT_KINDS = ['sport', 'culture', 'science', 'workshop', 'volunteer', 'debate', 'cinema', 'career', 'other'] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export const KIND: Record<EventKind, { emoji: string; color: string; dark: string; label: Key }> = {
  sport: { emoji: '⚽', color: '#16a34a', dark: '#14532d', label: 'ev2.k_sport' },
  culture: { emoji: '🎭', color: '#c026d3', dark: '#701a75', label: 'ev2.k_culture' },
  science: { emoji: '🔬', color: '#2563eb', dark: '#1e3a8a', label: 'ev2.k_science' },
  workshop: { emoji: '🛠️', color: '#ea580c', dark: '#7c2d12', label: 'ev2.k_workshop' },
  volunteer: { emoji: '🤝', color: '#0d9488', dark: '#134e4a', label: 'ev2.k_volunteer' },
  debate: { emoji: '🎤', color: '#dc2626', dark: '#7f1d1d', label: 'ev2.k_debate' },
  cinema: { emoji: '🎬', color: '#7c3aed', dark: '#3b0764', label: 'ev2.k_cinema' },
  career: { emoji: '💼', color: '#0369a1', dark: '#0c4a6e', label: 'ev2.k_career' },
  other: { emoji: '🎉', color: '#C41230', dark: '#7f0d1f', label: 'ev2.k_other' },
}

export const kindOf = (k: string | null | undefined): EventKind => ((EVENT_KINDS as readonly string[]).includes(k ?? '') ? (k as EventKind) : 'other')

// Достижения: считаются из user_achievements() — отметок на мероприятиях, типов, оценок и идей
export type AchievementStats = { events: number; points: number; kinds: Record<string, number>; ratings: number; ideas: number; ideas_ok: number }
export const ACHIEVEMENTS: { id: string; emoji: string; title: Key; desc: Key; goal: number; value: (s: AchievementStats) => number }[] = [
  { id: 'first', emoji: '🎟️', title: 'ev2.a_first', desc: 'ev2.a_first_d', goal: 1, value: (s) => s.events },
  { id: 'regular', emoji: '⭐', title: 'ev2.a_regular', desc: 'ev2.a_regular_d', goal: 5, value: (s) => s.events },
  { id: 'star', emoji: '🌟', title: 'ev2.a_star', desc: 'ev2.a_star_d', goal: 15, value: (s) => s.events },
  { id: 'volunteer', emoji: '🤝', title: 'ev2.a_volunteer', desc: 'ev2.a_volunteer_d', goal: 1, value: (s) => s.kinds.volunteer ?? 0 },
  { id: 'sport', emoji: '🏅', title: 'ev2.a_sport', desc: 'ev2.a_sport_d', goal: 3, value: (s) => s.kinds.sport ?? 0 },
  { id: 'art', emoji: '🎭', title: 'ev2.a_art', desc: 'ev2.a_art_d', goal: 3, value: (s) => (s.kinds.culture ?? 0) + (s.kinds.cinema ?? 0) },
  { id: 'science', emoji: '🔬', title: 'ev2.a_science', desc: 'ev2.a_science_d', goal: 3, value: (s) => (s.kinds.science ?? 0) + (s.kinds.workshop ?? 0) },
  { id: 'critic', emoji: '✍️', title: 'ev2.a_critic', desc: 'ev2.a_critic_d', goal: 3, value: (s) => s.ratings },
  { id: 'ideas', emoji: '💡', title: 'ev2.a_ideas', desc: 'ev2.a_ideas_d', goal: 1, value: (s) => s.ideas_ok },
  { id: 'points', emoji: '🏆', title: 'ev2.a_points', desc: 'ev2.a_points_d', goal: 50, value: (s) => s.points },
]
