// Тревога (миграция 20261112000003_emergency): виды, цвета, памятки и экстренные номера РК
export const ALERT_KINDS = ['earthquake', 'fire', 'evacuation', 'lockdown', 'gas', 'other'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
export const ALERT_EMOJI: Record<AlertKind, string> = { earthquake: '🌍', fire: '🔥', evacuation: '🏃', lockdown: '🔒', gas: '☣️', other: '⚠️' }
// сколько пунктов в памятке (ключи al.tip_<kind>_<n>)
export const ALERT_TIPS: Record<AlertKind, number> = { earthquake: 5, fire: 5, evacuation: 4, lockdown: 5, gas: 4, other: 3 }

export type EmergencyAlert = {
  id: string; kind: AlertKind; message: string | null; place: string | null; drill: boolean
  status: 'active' | 'resolved'; created_at: string; resolved_at: string | null; resolved_note: string | null
  source?: 'manual' | 'auto'; updated_at?: string | null
}
export type CheckinStatus = 'safe' | 'need_help'

export const EMERGENCY_NUMBERS = [
  { n: '112', key: 'al.n_112' },
  { n: '101', key: 'al.n_101' },
  { n: '102', key: 'al.n_102' },
  { n: '103', key: 'al.n_103' },
  { n: '104', key: 'al.n_104' },
] as const

export const alertColor = (drill: boolean) => (drill ? '#D97706' : '#DC2626')

// короткая «сирена» через Web Audio (браузер может не дать звук без нажатия — тогда только вибрация)
export function playSiren(times = 3) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    void ctx.resume()
    const g = ctx.createGain()
    g.gain.value = 0.18
    g.connect(ctx.destination)
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.connect(g)
    const t0 = ctx.currentTime
    for (let i = 0; i < times * 2; i++) o.frequency.setValueAtTime(i % 2 ? 620 : 880, t0 + i * 0.45)
    o.start(t0)
    o.stop(t0 + times * 0.9)
    o.onended = () => void ctx.close()
  } catch {}
  try {
    navigator.vibrate?.([400, 150, 400, 150, 400])
  } catch {}
}
