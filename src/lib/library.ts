export const CATEGORY_LABEL: Record<string, string> = {
  fiction: 'Худ. лит-ра',
  academic: 'Науч. лит-ра',
  textbook: 'УМК',
}

export const CATEGORIES = ['fiction', 'academic', 'textbook'] as const

export const LOAN_STATUS: Record<string, { label: string; bg: string; color: string }> = {
  requested: { label: 'Заявка отправлена', bg: 'var(--tint-amber)', color: '#B45309' },
  approved: { label: 'Одобрено · ждите выдачи', bg: 'var(--tint-blue)', color: '#1D4E89' },
  issued: { label: 'У вас на руках', bg: 'var(--tint-green)', color: '#15803D' },
  rejected: { label: 'Отклонено', bg: 'var(--tint-red)', color: '#C41230' },
  returned: { label: 'Возвращена', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' },
  cancelled: { label: 'Отменена', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' },
}
