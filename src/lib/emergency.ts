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

// ---------- громкая сирена до нажатия «Выключить звук» (землетрясение) ----------
// Браузер даёт звук только после хотя бы одного нажатия на странице, поэтому общий AudioContext
// «разблокируем» заранее — при первом касании портала. Громкость системы сайт менять не может:
// играем на максимуме, который даёт браузер (через компрессор, чтобы было громко без хрипа).
let ctx: AudioContext | null = null
let sirenNodes: { stop: () => void } | null = null
let vibeTimer: ReturnType<typeof setInterval> | null = null

function audioCtx(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AC()
    }
    // iPhone: играть даже при беззвучном режиме переключателя
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'playback'
    return ctx
  } catch {
    return null
  }
}
/** вызвать один раз при загрузке: первое касание страницы разблокирует звук для будущей тревоги */
export function primeAlertAudio() {
  const unlock = () => {
    const c = audioCtx()
    if (c && c.state === 'suspended') void c.resume()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock)
}
export function sirenBlocked() {
  return !ctx || ctx.state !== 'running'
}
/** громкость: high — реальная тревога, medium — учебная */
export function startSiren(level: 'high' | 'medium') {
  stopSiren()
  const c = audioCtx()
  if (c) {
    void c.resume()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 6
    comp.connect(c.destination)
    const g = c.createGain()
    g.gain.value = level === 'high' ? 0.9 : 0.45
    g.connect(comp)
    // два голоса (пила + квадрат) и «вой» вверх-вниз, как у сирены
    const o1 = c.createOscillator()
    const o2 = c.createOscillator()
    o1.type = 'sawtooth'
    o2.type = 'square'
    const lfo = c.createOscillator()
    const depth = c.createGain()
    lfo.frequency.value = 0.7
    depth.gain.value = 260
    lfo.connect(depth)
    o1.frequency.value = 760
    o2.frequency.value = 763
    depth.connect(o1.frequency)
    depth.connect(o2.frequency)
    const g2 = c.createGain()
    g2.gain.value = 0.35
    o1.connect(g)
    o2.connect(g2)
    g2.connect(g)
    const t = c.currentTime
    o1.start(t)
    o2.start(t)
    lfo.start(t)
    sirenNodes = {
      stop: () => {
        try {
          o1.stop()
          o2.stop()
          lfo.stop()
          comp.disconnect()
        } catch {}
      },
    }
  }
  try {
    navigator.vibrate?.([700, 300])
    vibeTimer = setInterval(() => navigator.vibrate?.([700, 300]), 1000)
  } catch {}
}
export function stopSiren() {
  sirenNodes?.stop()
  sirenNodes = null
  if (vibeTimer) clearInterval(vibeTimer)
  vibeTimer = null
  try {
    navigator.vibrate?.(0)
  } catch {}
}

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
