'use client'

// Вступление презентации — по мотивам надписи на стене колледжа «The best time to start is N:OW».
// Лист бумаги (вмятины, сгибы, зерно) медленно плывёт и шуршит. Надпись и огромные «часы» из красных палочек
// сначала появляются повёрнутыми и наклонёнными, как в кадре фильма, и во время отсчёта 00:05 → 00:00
// камера разворачивает их «в фас». На нуле цифры перестраиваются в N:OW (двоеточие на месте, «0» становится «O»),
// потом лист переворачивается, как страница книги, — под ним уже первый слайд.
// Шорох бумаги — синтезирован в браузере (шум через фильтры), отдельный звуковой файл не нужен.
// Нажатие или любая клавиша — пропустить.

import { useEffect, useRef, useState } from 'react'

// семь палочек цифры (как на электронных часах): a — верх, b/c — справа, d — низ, e/f — слева, g — середина
const SEG: Record<string, [number, number, number, number]> = {
  a: [9, 0, 42, 8],
  b: [52, 9, 8, 37],
  c: [52, 54, 8, 37],
  d: [9, 92, 42, 8],
  e: [0, 54, 8, 37],
  f: [0, 9, 8, 37],
  g: [9, 46, 42, 8],
}
const DIGIT: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd' }
// N:OW из тех же палочек: N — две стойки и диагональ; O — как «0»; W — стойки, низ, короткая палочка и точка
const N_SEGS = 'bcef'
const W_SEGS = 'bcdef'

const X = [0, 80, 200, 280] // где стоят четыре цифры; двоеточие — между второй и третьей
const START = 5
const TICK0 = 900 // первая секунда отсчёта
const ZERO = TICK0 + START * 1000
const TURN = ZERO + 3300 // лист переворачивается
const TURN_MS = 1500

type Phase = 'count' | 'zero' | 'now' | 'turn'

// ---- шорох бумаги: белый шум → полосовой фильтр, громкость «рваная» (много мелких хрустов) ----
function rustle(ctx: AudioContext, at: number, dur: number, vol: number, sweep = false) {
  const len = Math.ceil(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 0.9
  band.frequency.setValueAtTime(sweep ? 1800 : 3200 + Math.random() * 1500, at)
  if (sweep) band.frequency.linearRampToValueAtTime(5200, at + dur)
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 700
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, at)
  // хрусты: короткие всплески случайной силы, к краям тише
  for (let t = 0; t < dur; t += 0.012 + Math.random() * 0.03) {
    const edge = Math.sin((t / dur) * Math.PI)
    g.gain.linearRampToValueAtTime(vol * edge * Math.pow(Math.random(), 2.2), at + t)
  }
  g.gain.linearRampToValueAtTime(0, at + dur)
  src.connect(band).connect(hp).connect(g).connect(ctx.destination)
  src.start(at)
  src.stop(at + dur + 0.05)
}

function Digit({ x, on, extra }: { x: number; on: string; extra?: 'n' | 'w' | 'hide' }) {
  return (
    <g transform={`translate(${x} 0)`} className={extra === 'hide' ? 'pz-cd-gone' : undefined}>
      {Object.entries(SEG).map(([k, [sx, sy, w, h]]) => (
        <rect key={k} x={sx} y={sy} width={w} height={h} className="pz-seg" data-on={on.includes(k) || undefined} />
      ))}
      {/* диагональ N и середина W — появляются только на «N:OW» */}
      <polygon points="9,9 19,9 51,83 51,91 41,91 9,17" className="pz-seg pz-seg-x" data-on={extra === 'n' || undefined} />
      <rect x={26} y={62} width={8} height={29} className="pz-seg pz-seg-x" data-on={extra === 'w' || undefined} />
      <circle cx={30} cy={50} r={5} className="pz-seg pz-seg-x" data-on={extra === 'w' || undefined} />
    </g>
  )
}

export default function Countdown({ onReveal, onDone, slogan }: { onReveal: () => void; onDone: () => void; slogan: string }) {
  const [sec, setSec] = useState(START)
  const [phase, setPhase] = useState<Phase>('count')
  const tick = useRef<SVGGElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t: ReturnType<typeof setTimeout>[] = []
    const at = (ms: number, f: () => void) => t.push(setTimeout(f, ms))
    // лист чуть вздрагивает — вместе с шорохом (поверх его медленного «дыхания»)
    const ruffle = (k = 1) => {
      sheet.current?.animate(
        [{ transform: 'none' }, { transform: `rotateX(${1.2 * k}deg) skewY(${-0.25 * k}deg) translateY(${-3 * k}px)` }, { transform: `rotateX(${-0.6 * k}deg)` }, { transform: 'none' }],
        { duration: 700, easing: 'ease-in-out', composite: 'add' },
      )
    }
    // звук: браузер может не разрешить без нажатия на этой странице — тогда просто тихо
    let ctx: AudioContext | null = null
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctx) {
        ctx = new Ctx()
        void ctx.resume().catch(() => {})
      }
    } catch {
      ctx = null
    }
    const sound = (dur: number, vol: number, sweep = false) => {
      if (ctx && ctx.state === 'running') rustle(ctx, ctx.currentTime + 0.01, dur, vol, sweep)
    }
    // лист «ложится» — шорох; посреди отсчёта ещё раз шевелится; переворот — громкий шорох
    at(150, () => { sound(0.7, 0.16); ruffle(1) })
    at(3300, () => { sound(0.45, 0.08); ruffle(0.6) })
    for (let k = 1; k <= START; k++) at(TICK0 + k * 1000, () => setSec(START - k))
    at(ZERO, () => setPhase('zero'))
    at(ZERO + 900, () => setPhase('now'))
    at(TURN - 250, () => sound(1.3, 0.24, true))
    at(TURN, () => { setPhase('turn'); onReveal() })
    at(TURN + TURN_MS, onDone)
    return () => {
      t.forEach(clearTimeout)
      void ctx?.close().catch(() => {})
    }
  }, [onReveal, onDone])

  // каждая смена секунды — часы чуть «вздрагивают»
  useEffect(() => {
    tick.current?.animate([{ transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.3,1.4,.5,1)' })
  }, [sec, phase])

  const word = phase === 'now' || phase === 'turn'
  const s = String(sec).padStart(2, '0')
  const digits = ['0', '0', s[0], s[1]]

  return (
    <div className={`pz-cd pz-cd-${phase}`} onClick={(e) => { e.stopPropagation(); onDone() }} role="presentation">
      {/* переворот страницы — внешняя обёртка; «дыхание» листа — внутренняя */}
      <div className="pz-turn">
        <div ref={sheet} className="pz-sheet">
          {/* бумага: рельеф мятого листа (свет на неровностях), мелкое зерно, сгибы, тень по краям */}
          <svg className="pz-paper" aria-hidden>
            <filter id="pzCrumple" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.0042" numOctaves="6" seed="11" result="n" />
              <feDiffuseLighting in="n" lightingColor="#fff" surfaceScale="7" result="l">
                <feDistantLight azimuth="225" elevation="42" />
              </feDiffuseLighting>
              <feComponentTransfer>
                <feFuncR type="gamma" exponent="1.6" />
                <feFuncG type="gamma" exponent="1.6" />
                <feFuncB type="gamma" exponent="1.6" />
              </feComponentTransfer>
            </filter>
            <filter id="pzGrain" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3" />
              <feColorMatrix values="0 0 0 0 .35  0 0 0 0 .3  0 0 0 0 .25  0 0 0 .5 0" />
            </filter>
            <rect width="100%" height="100%" filter="url(#pzCrumple)" className="pz-paper-relief" />
            <rect width="100%" height="100%" filter="url(#pzGrain)" className="pz-paper-grain" />
          </svg>
          <span className="pz-paper-fold" aria-hidden />

          <div className="pz-cd-stage">
            <p className="pz-cd-slogan">{slogan}</p>
            <svg className="pz-cd-clock" viewBox="-6 -6 352 112" aria-label={word ? 'N:OW' : `00:${s}`}>
              <g className="pz-cd-shift">
                <g ref={tick} className="pz-cd-tick">
                  <Digit x={X[0]} on={word ? '' : DIGIT[digits[0]]} extra={word ? 'hide' : undefined} />
                  <Digit x={X[1]} on={word ? N_SEGS : DIGIT[digits[1]]} extra={word ? 'n' : undefined} />
                  <g className="pz-cd-colon">
                    <circle cx={170} cy={34} r={7} className="pz-seg" data-on />
                    <circle cx={170} cy={66} r={7} className="pz-seg" data-on />
                  </g>
                  <Digit x={X[2]} on={word ? DIGIT['0'] : DIGIT[digits[2]]} />
                  <Digit x={X[3]} on={word ? W_SEGS : DIGIT[digits[3]]} extra={word ? 'w' : undefined} />
                </g>
              </g>
            </svg>
          </div>
          {/* тень на сгибе страницы при перевороте */}
          <span className="pz-turn-shade" aria-hidden />
        </div>
      </div>
    </div>
  )
}
