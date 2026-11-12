// IT-техник: общие типы, списки и подписи (миграция 20261112000001_tech_support)
export const TECH_KINDS = ['projector', 'pc', 'network', 'printer', 'audio', 'software', 'other'] as const
export type TechKind = (typeof TECH_KINDS)[number]
export type TechStatus = 'new' | 'accepted' | 'arrived' | 'fixed' | 'cannot_fix' | 'cancelled'
export const TECH_ACTIVE: TechStatus[] = ['new', 'accepted', 'arrived']
export const TECH_KIND_EMOJI: Record<TechKind, string> = { projector: '📽️', pc: '🖥️', network: '📶', printer: '🖨️', audio: '🔊', software: '💾', other: '🔧' }

export const EQUIP_KINDS = ['projector', 'pc', 'laptop', 'printer', 'tv', 'network', 'audio', 'other'] as const
export type EquipKind = (typeof EQUIP_KINDS)[number]
export const EQUIP_STATUSES = ['ok', 'broken', 'repair', 'written_off'] as const
export type EquipStatus = (typeof EQUIP_STATUSES)[number]
export const EQUIP_EMOJI: Record<EquipKind, string> = { projector: '📽️', pc: '🖥️', laptop: '💻', printer: '🖨️', tv: '📺', network: '📶', audio: '🔊', other: '🔧' }
export const EQUIP_TONE: Record<EquipStatus, { bg: string; fg: string }> = {
  ok: { bg: 'rgba(22,128,61,.12)', fg: '#15803D' },
  broken: { bg: 'rgba(220,38,38,.12)', fg: '#B91C1C' },
  repair: { bg: 'rgba(217,119,6,.14)', fg: '#B45309' },
  written_off: { bg: 'rgba(107,114,128,.15)', fg: '#6B7280' },
}

export type TechTicket = {
  id: string; room: string; kind: TechKind; urgent: boolean; note: string | null; status: TechStatus
  created_at: string; accepted_at: string | null; arrived_at: string | null; closed_at: string | null
  outcome: string | null; rating: -1 | 1 | null; rating_note: string | null
  equipment_id: string | null
  caller?: string | null; group?: string | null; photo?: string | null; equipment?: string | null
}
export type Room = { id: string; name: string; building: string | null; note: string | null }
export type Equipment = { id: string; room_id: string; kind: EquipKind; name: string; inv_number: string | null; status: EquipStatus; note: string | null }
export type TechNotice = { id: string; title: string; body: string | null; area: string | null; severity: 'info' | 'warning' | 'outage'; until_at: string | null; active: boolean; created_at: string; resolved_at: string | null }
export const NOTICE_TONE: Record<TechNotice['severity'], { bg: string; border: string; fg: string; emoji: string }> = {
  info: { bg: 'rgba(37,99,235,.08)', border: 'rgba(37,99,235,.35)', fg: '#1D4ED8', emoji: 'ℹ️' },
  warning: { bg: 'rgba(217,119,6,.09)', border: 'rgba(217,119,6,.4)', fg: '#B45309', emoji: '⚠️' },
  outage: { bg: 'rgba(220,38,38,.08)', border: 'rgba(220,38,38,.4)', fg: '#B91C1C', emoji: '🔴' },
}
