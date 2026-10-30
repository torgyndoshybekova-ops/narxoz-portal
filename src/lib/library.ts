import type { Key } from '@/lib/i18n/dict'

export const CATEGORY_LABEL: Record<string, Key> = {
  fiction: 'ev.cat_fiction',
  academic: 'ev.cat_academic',
  textbook: 'ev.cat_textbook',
}

export const CATEGORIES = ['fiction', 'academic', 'textbook'] as const

export const LOAN_STATUS: Record<string, { label: Key; bg: string; color: string }> = {
  requested: { label: 'ev.loan_requested', bg: 'var(--tint-amber)', color: '#B45309' },
  approved: { label: 'ev.loan_approved', bg: 'var(--tint-blue)', color: '#1D4E89' },
  issued: { label: 'ev.loan_issued', bg: 'var(--tint-green)', color: '#15803D' },
  rejected: { label: 'ev.loan_rejected', bg: 'var(--tint-red)', color: '#C41230' },
  returned: { label: 'ev.loan_returned', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' },
  cancelled: { label: 'ev.loan_cancelled', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' },
}
