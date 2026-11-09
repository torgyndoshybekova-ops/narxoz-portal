'use client'

// Звуки заставки NC — синтез через Web Audio прямо в браузере: без аудиофайлов и чужих записей.
// Браузеры не дают сайту звучать до первого нажатия, поэтому «разблокируем» звук на первом касании,
// а заставку при загрузке страницы (до любого нажатия) оставляем беззвучной.

const KEY = 'nx-splash-sound'
const VOL = 0.55 // 0.3 на динамиках ноутбука почти не слышно
let ctx: AudioContext | null = null
let master: GainNode | null = null

export function soundOn() {
  try { return localStorage.getItem(KEY) !== '0' } catch { return true }
}
export function setSoundOn(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch {}
}

// создаём/будим AudioContext только внутри нажатия пользователя
export function unlockSound() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      // iPhone: без этого беззвучный режим (переключатель сбоку) глушит Web Audio целиком
      const nav = navigator as unknown as { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = VOL
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {}
}

const ready = () => !!ctx && !!master && ctx.state === 'running'

// базовый «тон»: частота скользит от f0 к f1, громкость быстро нарастает и затухает
function tone(f0: number, f1: number, dur: number, type: OscillatorType, gain: number, delay = 0) {
  if (!ctx || !master) return
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + dur + 0.02)
}

// шум через полосовой фильтр — «вжух», «свуш», шлепок
function noise(dur: number, fFrom: number, fTo: number, gain: number, q = 1.2) {
  if (!ctx || !master) return
  const t = ctx.currentTime
  const len = Math.ceil(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(fFrom, t)
  f.frequency.exponentialRampToValueAtTime(fTo, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master)
  src.start(t)
  src.stop(t + dur + 0.02)
}

// «колокольчик»: основной тон + негармонические обертоны
function bell(f: number, delay: number, gain = 0.5, dur = 0.9) {
  tone(f, f, dur, 'sine', gain, delay)
  tone(f * 2.76, f * 2.76, dur * 0.5, 'sine', gain * 0.25, delay)
  tone(f * 5.4, f * 5.4, dur * 0.25, 'sine', gain * 0.1, delay)
}
// щипок струны (домбра): треугольная волна с очень быстрым затуханием
function pluck(f: number, delay: number, gain = 0.55) {
  tone(f, f * 0.995, 0.45, 'triangle', gain, delay)
  tone(f * 2, f * 2, 0.18, 'sine', gain * 0.3, delay)
}

export type Sfx = 'land' | 'pop' | 'boing' | 'boingHi' | 'push' | 'whoosh' | 'thud' | 'boom' | 'whirl' | 'jingle' | 'swoosh'

// праздник по Алматы — тот же расчёт, что и в layout
function occasion() {
  const md = new Date(Date.now() + 18e6).toISOString().slice(5, 10)
  return md >= '12-25' || md <= '01-02' ? 'newyear' : md >= '03-21' && md <= '03-23' ? 'nauryz' : ''
}

// p — множитель высоты (при ускорении заставки звуки становятся выше и короче)
export function sfx(name: Sfx, p = 1) {
  if (!ready()) return
  const s = 1 / Math.sqrt(p) // длительность
  switch (name) {
    case 'land': // N приземлился — мягкий глухой шлепок
      tone(150 * p, 70 * p, 0.16 * s, 'sine', 0.7); noise(0.08 * s, 400, 200, 0.2); break
    case 'pop': // C появился
      tone(520 * p, 880 * p, 0.09 * s, 'sine', 0.45); break
    case 'boing': // желейный прыжок N
      tone(180 * p, 420 * p, 0.22 * s, 'triangle', 0.5); tone(360 * p, 840 * p, 0.18 * s, 'sine', 0.15); break
    case 'boingHi': // C пружинит — тоньше
      tone(320 * p, 760 * p, 0.2 * s, 'triangle', 0.45); break
    case 'push': // N толкает C — «бвоньк»
      tone(240 * p, 120 * p, 0.28 * s, 'triangle', 0.6); tone(480 * p, 300 * p, 0.2 * s, 'sine', 0.2); break
    case 'whoosh': // уклонение / прыжок вверх
      noise(0.32 * s, 600 * p, 2600 * p, 0.35, 1.6); break
    case 'thud': // N споткнулся
      tone(110 * p, 60 * p, 0.2 * s, 'sine', 0.55); break
    case 'boom': // удар сверху
      tone(90 * p, 38 * p, 0.45 * s, 'sine', 0.9); noise(0.25 * s, 300, 90, 0.4, 0.8); break
    case 'whirl': // C крутится в воздухе
      noise(0.45 * s, 900 * p, 1800 * p, 0.25, 3); tone(400 * p, 900 * p, 0.4 * s, 'sine', 0.12); break
    case 'jingle': { // появилось NARXOZ COLLEGE
      const occ = occasion()
      if (occ === 'newyear') { [784, 988, 1175, 1568].forEach((f, i) => bell(f * p, i * 0.11 * s, 0.4)) }
      else if (occ === 'nauryz') { [294, 440, 392, 587].forEach((f, i) => pluck(f * p, i * 0.1 * s)) }
      else { bell(784 * p, 0, 0.45, 0.8 * s); bell(1175 * p, 0.13 * s, 0.4, 1 * s) }
      break
    }
    case 'swoosh': // N растягивается — переход на сайт
      noise(0.55 * s, 300 * p, 3200 * p, 0.3, 0.9); break
  }
}

// сценарии: время (с, при --k = 1) → звук; совпадают с ключевыми кадрами в globals.css
const N0 = 0.1, ND = 2.5
const at = (pct: number) => N0 + ND * pct
const COMMON: [number, Sfx][] = [[at(0.11), 'land'], [at(0.14), 'pop'], [at(0.27), 'boing'], [at(0.46), 'boing'], [2.1, 'jingle'], [3.65, 'swoosh']]
export const SPLASH_SFX: Record<string, [number, Sfx][]> = {
  push: [...COMMON, [at(0.51), 'push'], [at(0.73), 'boingHi'], [at(0.79), 'land']],
  dodge: [...COMMON, [at(0.5), 'whoosh'], [at(0.53), 'thud'], [at(0.73), 'boingHi'], [at(0.79), 'land']],
  slam: [[at(0.11), 'land'], [at(0.14), 'pop'], [at(0.42), 'whoosh'], [at(0.5), 'boom'], [at(0.6), 'whirl'], [at(0.74), 'land'], [2.1, 'jingle'], [3.65, 'swoosh']],
}
