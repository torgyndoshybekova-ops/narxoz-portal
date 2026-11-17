// Уборка: что можно сообщить уборщику и что уборщик просит закупить (подписи — в i18n: cl.i_<item>)
export const REQUEST_ITEMS = ['paper', 'soap', 'trash', 'spill', 'cleaning', 'other'] as const
export const SUPPLY_ITEMS = ['paper', 'soap', 'towels', 'bags', 'detergent', 'other'] as const
export type CleaningItem = (typeof REQUEST_ITEMS)[number] | (typeof SUPPLY_ITEMS)[number]

export const ITEM_EMOJI: Record<CleaningItem, string> = {
  paper: '🧻', soap: '🧼', towels: '🧻', trash: '🗑️', spill: '💧', cleaning: '🧹', bags: '🛍️', detergent: '🧴', other: '✏️',
}

export type CleaningReport = {
  id: string
  type: 'request' | 'supply' | 'cleaned'
  item: CleaningItem
  place: string | null
  note: string | null
  status: 'open' | 'done'
  created_at: string
  done_at: string | null
  created_by: string
}

// кому видна страница уборщика: сам уборщик и администрация (только просмотр закупок — завуч и директор)
export const JANITOR_VIEW = ['janitor', 'admin', 'director', 'deputy'] as const
