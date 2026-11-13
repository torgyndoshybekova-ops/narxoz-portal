// Типы оценок в журнале. В базе — grades.kind (миграция 20261113000005_grade_rules).
// Показываем меткой-буквой на оценке; цвет оценки по-прежнему означает уровень (зелёный / жёлтый / красный).
import type { Key } from '@/lib/i18n/dict'

export const GRADE_KINDS = ['current', 'practical', 'lab', 'control', 'midterm', 'srs', 'sros', 'oral'] as const
export type GradeKind = (typeof GRADE_KINDS)[number]

export const isGradeKind = (k: unknown): k is GradeKind => typeof k === 'string' && (GRADE_KINDS as readonly string[]).includes(k)
export const kindName = (k: GradeKind) => `gk.${k}` as Key
export const kindShort = (k: GradeKind) => `gk.s_${k}` as Key
// СРС и СРОС — не урок: ставятся в любой день (например, на дату срока задания)
export const KIND_ANY_DAY: readonly GradeKind[] = ['srs', 'sros']
// свободно исправлять — 7 дней после урока, дальше — с причиной
export const FREE_EDIT_DAYS = 7
