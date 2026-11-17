// Музыка для пьесы «Робот и Индивид»: Ф. Шопен, Ноктюрн ми минор, соч. 72 № 1.
// Запись: Luke Faulkner (Musopen), лицензия CC BY 4.0 — поэтому в сцене есть подпись с исполнителем.
// Файл кладёт автор проекта: public/audio/nocturne-72-1.mp3. Нет файла — пьеса просто идёт без музыки.
// Звук запускаем прямо в нажатии на «Диалог» (иначе браузер не даст играть), громкость — через WebAudio:
// на iPhone свойство volume у <audio> не работает, а усилитель (GainNode) работает.

export const NOCTURNE_SRC = '/audio/nocturne-72-1.mp3'
export const NOCTURNE_VOLUME = 0.22 // тихо, фоном

export type Music = { audio: HTMLAudioElement; ctx: AudioContext; gain: GainNode }

export function startMusic(): Music | null {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return null
    const audio = new Audio(NOCTURNE_SRC)
    audio.loop = false // играет один раз: пьеса подстраивает темп так, чтобы закончиться вместе с музыкой
    audio.preload = 'auto'
    const ctx = new Ctx()
    const gain = ctx.createGain()
    gain.gain.value = 0
    ctx.createMediaElementSource(audio).connect(gain).connect(ctx.destination)
    void audio.play().catch(() => {}) // файла нет или браузер против — молча без музыки
    return { audio, ctx, gain }
  } catch {
    return null
  }
}

// плавно к громкости v за sec секунд
export function fadeMusic(m: Music | null, v: number, sec: number) {
  if (!m) return
  try {
    const now = m.ctx.currentTime
    m.gain.gain.cancelScheduledValues(now)
    m.gain.gain.setValueAtTime(m.gain.gain.value, now)
    m.gain.gain.linearRampToValueAtTime(v, now + sec)
  } catch {}
}

export function stopMusic(m: Music | null) {
  if (!m) return
  try {
    m.audio.pause()
    m.audio.removeAttribute('src')
    void m.ctx.close()
  } catch {}
}
