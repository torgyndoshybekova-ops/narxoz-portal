'use client'

// Пьеса «Робот и Индивид» (текст — автор проекта): страница плавно уходит в ночь, двое сидят на холме,
// смотрят на луну и разговаривают. Реплики — субтитрами, слова проявляются по одному.
// Перебивать (нажатие по сцене, клавиши) — иногда не замечают, иногда сердятся; если перебить много раз —
// уходят «договорить в другой раз». ✕ или Esc — остановить. Вкладку свернули — пьеса ждёт.
// В конце ночь растворяется, и страница снова такая, как была.
// «Кино»: чёрные полосы сверху и снизу, медленный наезд камеры, виньетка и зерно, титр в начале.
// Двое сидят, переглядываются, смотрят на луну и по сторонам. Тихо играет ноктюрн Шопена (lib/nocturne).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Volume2, VolumeX, X } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key as I18nKey } from '@/lib/i18n/dict'
import { RobotSvg } from '@/components/PortalRobot'
import { fadeMusic, NOCTURNE_VOLUME, stopMusic, type Music } from '@/lib/nocturne'

type Who = 'r' | 'i' | 's' // робот, Индивид, ремарка
type Line = { who: Who; text: string }
type Phase = 'dusk' | 'play' | 'dawn'

const N = 41
const LAUGH = 25 // «(смеются)»
const DUSK_MS = 6800 // страница уходит в ночь, титр
const DAWN_MS = 2600 // ночь растворяется
const STOP_MS = 1300
const MAX_INTERRUPTS = 6
const SILENCE_MS = 4500 // музыка закончилась — ещё немного тишины, потом ночь растворяется
const INDIVID_SIZE = 32 * 4
const SIT_FRAME = 4 // кадр «присел» — Индивид сидит

// длинные реплики делим на куски по предложениям, чтобы субтитр помещался в две-три строки
function chunks(text: string, max = 100): string[] {
  const parts = text.split(/(?<=[.!?…])\s+/)
  const out: string[] = []
  for (const p of parts) {
    const last = out[out.length - 1]
    if (last && last.length + p.length + 1 <= max) out[out.length - 1] = `${last} ${p}`
    else out.push(p)
  }
  return out
}
const lineMs = (l: Line) => (l.who === 's' ? 2600 : Math.min(9000, 1700 + l.text.length * 52))

// звёзды: одинаковые при каждом показе (детерминированный «случай»)
function fr(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
const STARS = Array.from({ length: 150 }, (_, i) => ({
  x: fr(i) * 100,
  y: fr(i + 500) * 62,
  s: 1 + fr(i + 900) * 1.8,
  d: 2 + fr(i + 1300) * 4,
  o: fr(i + 1700) * 4,
}))
const FLIES = Array.from({ length: 12 }, (_, i) => ({ x: 8 + fr(i + 40) * 84, y: 62 + fr(i + 80) * 30, d: 6 + fr(i + 120) * 8, o: fr(i + 160) * 6 }))

export default function IndividPlay({ onClose, music }: { onClose: (finished: boolean) => void; music: Music | null }) {
  const { t } = useI18n()
  const tk = useCallback((k: string) => t(k as I18nKey), [t])

  const lines = useMemo<Line[]>(() => {
    const out: Line[] = []
    for (let n = 1; n <= N; n++) {
      const who: Who = n === LAUGH ? 's' : n % 2 ? 'r' : 'i'
      const text = tk(`ind.p${String(n).padStart(2, '0')}`)
      for (const c of who === 's' ? [text] : chunks(text)) out.push({ who, text: c })
    }
    return out
  }, [tk])

  // сколько «обычного» времени осталось от каждой реплики до конца — для подстройки темпа под музыку
  const restMs = useMemo(() => {
    const out = new Array<number>(lines.length + 1).fill(0)
    for (let j = lines.length - 1; j >= 0; j--) out[j] = out[j + 1] + lineMs(lines[j]) + (j === lines.length - 1 ? 0 : 450)
    return out
  }, [lines])

  const [phase, setPhase] = useState<Phase>('dusk')
  const [idx, setIdx] = useState(-1)
  const [react, setReact] = useState<{ who: 'r' | 'i'; text: string; id: number } | null>(null)
  const [paused, setPaused] = useState(false)
  const [quick, setQuick] = useState(false) // остановили вручную — уходим быстрее
  const [muted, setMuted] = useState(false)
  // куда смотрят: робот — поворот головы (-1…1) и «вверх, на луну»; Индивид — вправо (1, к луне) или влево (-1, на робота)
  const [look, setLook] = useState<{ r: number; i: 1 | -1; up: boolean }>({ r: 0.8, i: 1, up: true })
  const interrupts = useRef(0)
  const lastPoke = useRef(0)
  const reactId = useRef(0)
  const leaving = useRef(false)
  const finished = useRef(false) // досмотрели до последней реплики

  const line = idx >= 0 ? lines[idx] : null

  const stop = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    setQuick(true)
    setReact(null)
    setPhase('dawn')
  }, [])

  // ход пьесы: каждый шаг ставит таймер на следующий
  useEffect(() => {
    if (paused) return
    let ms = 0
    let next: () => void
    if (phase === 'dusk') {
      ms = DUSK_MS
      next = () => {
        setPhase('play')
        setIdx(0)
      }
    } else if (phase === 'dawn') {
      ms = quick ? STOP_MS : DAWN_MS
      next = () => onClose(finished.current)
    } else if (react) {
      ms = 2300
      next = () => {
        if (interrupts.current >= MAX_INTERRUPTS) {
          leaving.current = true
          setReact(null)
          setPhase('dawn')
        } else setReact(null) // реплика начнётся заново
      }
    } else if (line) {
      const last = idx === lines.length - 1
      const base = lineMs(line) + (last ? 0 : 450)
      // темп под музыку: сколько осталось нот / сколько осталось текста — реплики чуть длиннее или короче,
      // чтобы последняя («Спасибо…») закончилась вместе с последней нотой; дальше — тишина
      let k = 1
      const a = music?.audio
      if (a && Number.isFinite(a.duration) && a.duration > 0 && !a.ended && restMs[idx] > 0) {
        k = Math.min(1.8, Math.max(0.7, ((a.duration - a.currentTime) * 1000) / restMs[idx]))
      }
      ms = base * k + (last ? SILENCE_MS : 0)
      next = () => {
        if (last) {
          leaving.current = true
          finished.current = true
          setPhase('dawn')
        } else setIdx((i) => i + 1)
      }
    } else return
    const id = setTimeout(next, ms)
    return () => clearTimeout(id)
  }, [phase, idx, line, lines.length, react, paused, quick, onClose, music, restMs])

  // музыка: тихо появляется вместе с ночью, уходит вместе с ней; свернули вкладку — пауза
  useEffect(() => {
    if (phase === 'dawn') fadeMusic(music, 0, (quick ? STOP_MS : DAWN_MS) / 1000)
    else fadeMusic(music, muted ? 0 : NOCTURNE_VOLUME, phase === 'dusk' ? 5 : 0.6)
  }, [music, phase, quick, muted])
  useEffect(() => {
    if (!music) return
    if (paused) music.audio.pause()
    else {
      void music.ctx.resume().catch(() => {})
      void music.audio.play().catch(() => {})
    }
  }, [music, paused])
  useEffect(() => () => stopMusic(music), [music])

  // живые взгляды: переглядываются, смотрят на луну, оглядываются; меняется каждые 2,5–7 с
  useEffect(() => {
    if (phase !== 'play' || paused) return
    const id = setTimeout(() => {
      const roll = Math.random()
      if (roll < 0.4) setLook({ r: 0.55, i: -1, up: false }) // друг на друга
      else if (roll < 0.72) setLook({ r: 0.9, i: 1, up: true }) // на луну
      else if (roll < 0.86) setLook({ r: -0.8, i: Math.random() < 0.5 ? -1 : 1, up: false }) // оглянулся
      else setLook({ r: 0, i: 1, up: false }) // задумался, смотрит перед собой
    }, 2500 + Math.random() * 4500)
    return () => clearTimeout(id)
  }, [phase, paused, look])

  // перебили: иногда не замечают, иногда сердятся
  const poke = useCallback(() => {
    if (phase !== 'play' || leaving.current) return
    const now = performance.now()
    if (now - lastPoke.current < 1200) return
    lastPoke.current = now
    interrupts.current += 1
    if (interrupts.current >= MAX_INTERRUPTS) {
      reactId.current += 1
      setReact({ who: 'r', text: tk('ind.int_end'), id: reactId.current })
      return
    }
    if (Math.random() < 0.4) return // не заметили
    const who: 'r' | 'i' = Math.random() < 0.5 ? 'r' : 'i'
    const pick = who === 'r' ? ['ind.int_r1', 'ind.int_r2'] : ['ind.int_i1', 'ind.int_i2']
    reactId.current += 1
    setReact({ who, text: tk(pick[Math.floor(Math.random() * 2)]), id: reactId.current })
  }, [phase, tk])

  // клавиатура: Esc — остановить, остальное — «перебили»; вкладку свернули — пауза
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop()
      else if (!e.repeat) poke()
    }
    const onVis = () => setPaused(document.hidden)
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [poke, stop])

  // пока идёт пьеса, страница под ней не прокручивается
  useEffect(() => {
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = prev
    }
  }, [])

  const speaking = react ? react.who : line && phase === 'play' ? line.who : null
  const laugh = line?.who === 's' && phase === 'play'
  const angryR = react?.who === 'r'
  const robotState = angryR ? 'angry' : laugh ? 'cheer' : 'idle'

  return createPortal(
    <div
      className={`ip ip-${phase}${quick ? ' ip-quick' : ''}`}
      role="dialog"
      aria-label={tk('ind.title')}
      onClick={poke}
    >
      {/* «мир» медленно приближается — наезд камеры */}
      <div className="ip-world">
        <div className="ip-sky" />
        <div className="ip-stars" aria-hidden>
          {STARS.map((s, i) => (
            <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDuration: `${s.d}s`, animationDelay: `${-s.o}s` }} />
          ))}
        </div>
        <span className="ip-shoot" aria-hidden />
        <div className="ip-moon" aria-hidden>
          <span />
        </div>
        <div className="ip-haze" aria-hidden />
        <svg className="ip-hills" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden>
          <path className="ip-hill-far" d="M0 170 C 220 120 380 150 560 135 C 760 118 900 160 1080 140 C 1250 122 1360 150 1440 140 L1440 320 L0 320 Z" />
          <path className="ip-hill-near" d="M0 250 C 160 215 300 175 470 172 C 640 170 760 215 960 230 C 1150 245 1320 225 1440 235 L1440 320 L0 320 Z" />
        </svg>
        <div className="ip-flies" aria-hidden>
          {FLIES.map((f, i) => (
            <i key={i} style={{ left: `${f.x}%`, top: `${f.y}%`, animationDuration: `${f.d}s`, animationDelay: `${-f.o}s` }} />
          ))}
        </div>

        {/* двое сидят на гребне холма; луна справа */}
        <div className="ip-pair" aria-hidden>
          <div className={`ip-char ip-robo${speaking === 'r' ? ' ip-talk' : ''}${angryR ? ' ip-angry' : ''}${laugh ? ' ip-laugh' : ''}`}>
            {react?.who === 'r' && <span key={react.id} className="ip-react">{react.text}</span>}
            <div className="robo ip-robo-svg" data-state={robotState} data-up={look.up || undefined} style={{ ['--look' as string]: look.r }}>
              <span className="robo-3d"><RobotSvg /></span>
            </div>
          </div>
          <div className={`ip-char ip-ind${speaking === 'i' ? ' ip-talk' : ''}${react?.who === 'i' ? ' ip-angry' : ''}${laugh ? ' ip-laugh' : ''}`}>
            {react?.who === 'i' && <span key={react.id} className="ip-react">{react.text}</span>}
            <div className="ip-ind-face" style={{ transform: `scaleX(${look.i})` }}>
              <div
                className="ip-ind-sprite"
                style={{ width: INDIVID_SIZE, height: INDIVID_SIZE, backgroundSize: `${INDIVID_SIZE * 8}px ${INDIVID_SIZE}px`, backgroundPosition: `${-SIT_FRAME * INDIVID_SIZE}px 0` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* плёнка: виньетка, зерно, чёрные полосы */}
      <div className="ip-vignette" aria-hidden />
      <div className="ip-grain" aria-hidden />
      <div className="ip-bar ip-bar-top" aria-hidden />
      <div className="ip-bar ip-bar-bottom" aria-hidden />
      {phase === 'dusk' && <div className="ip-title">{tk('ind.title')}</div>}

      {/* субтитры: имя и слова, проявляющиеся по одному */}
      <div className="ip-sub" aria-live="polite">
        {line && phase === 'play' && !react && (
          <p key={idx} className={`ip-line ip-line-${line.who}`}>
            {line.who !== 's' && <b>{line.who === 'r' ? tk('ind.who_r') : tk('ind.label')}</b>}
            <span>
              {line.text.split(' ').map((w, i) => (
                <span key={i} className="ip-w" style={{ animationDelay: `${i * 70}ms` }}>
                  {w}{' '}
                </span>
              ))}
            </span>
          </p>
        )}
      </div>

      {music && <div className="ip-credit">♪ {tk('ind.music')}</div>}
      <div className="ip-tools">
        {music && (
          <button
            type="button"
            className="ip-btn"
            aria-label={tk(muted ? 'ind.sound_on' : 'ind.sound_off')}
            onClick={(e) => {
              e.stopPropagation()
              setMuted((m) => !m)
            }}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        )}
        <button
          type="button"
          className="ip-btn"
          aria-label={tk('ind.stop')}
          onClick={(e) => {
            e.stopPropagation()
            stop()
          }}
        >
          <X size={16} /> <span className="ip-btn-label">{tk('ind.stop')}</span>
        </button>
      </div>
    </div>,
    document.body,
  )
}
