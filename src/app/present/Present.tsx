'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { assembleTo } from '@/lib/shatter'
import Countdown from './Countdown'
import QrAssemble from './QrAssemble'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { RobotSvg } from '@/components/PortalRobot'
import Confetti from '@/app/ai/Confetti'
import { P_N, P_A, P_R, P_X, P_O, P_Z } from '@/lib/brandLogo'
import { ChevronLeft, ChevronRight, X, Maximize, Minimize, Lock, LockOpen, Palette, Bell, Cloud, Laptop, Smartphone, Globe, Database, Send, ExternalLink } from 'lucide-react'
import './present.css'

// Презентация для защиты: 14 слайдов, все анимации — на CSS (present.css, префикс pz-).
// Управление: → / пробел / клик — дальше, ← — назад, F — во весь экран, свайп на телефоне.
// Каждый раз, когда слайд открывается, его содержимое создаётся заново (key) — анимации проигрываются снова.
// Три темы оформления (T или кнопка на панели): night — тёмная, paper — светлая, red — фирменный красный.

const SLIDES = ['title', 'problem', 'solution', 'day', 'numbers', 'vsk', 'arch', 'notify', 'security', 'offline', 'robot', 'demo', 'qr', 'next', 'thanks'] as const
type Slide = (typeof SLIDES)[number]

const LETTERS = [{ d: P_N }, { d: P_A, even: true }, { d: P_R, even: true }, { d: P_X }, { d: P_O, even: true }, { d: P_Z }]
const GAP = 16
// где лежат карточки «беспорядка» (в % от поля) и под каким углом
const CHAOS: [number, number, number][] = [[4, 6, -7], [58, 0, 5], [30, 38, -3], [72, 46, 8], [2, 66, 6], [44, 78, -6]]
const THEMES = ['night', 'paper', 'red'] as const
type Theme = (typeof THEMES)[number]

// заголовок по словам: каждое слово поднимается из-под невидимой линии, с небольшой задержкой
function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  return (
    <span className="pz-words">
      {text.split(' ').map((w, i, a) => (
        <span key={i} className="pz-w">
          <span style={{ animationDelay: `${delay + i * 0.07}s` }}>{w}{i < a.length - 1 ? '\u00a0' : ''}</span>
        </span>
      ))}
    </span>
  )
}

// роли по орбите (как в окне «Что умеет роль»)
const ROLES = ['🎓', '👩‍🏫', '👨‍👩‍👧', '🏛️', '📋', '🌟', '🗂️', '🛠️', '🩺', '💬', '🤝', '📚', '☕', '🔑', '📣', '🧹', '⚙️']

function Wordmark() {
  return (
    <svg className="pz-word" viewBox={`8 8 ${856 + GAP * (LETTERS.length - 1)} 234`} aria-label="NARXOZ">
      {LETTERS.map((l, i) => (
        <g key={i} transform={`translate(${i * GAP} 0)`}>
          <g transform="translate(0 9)">
            <path className="pz-letter pz-depth" d={l.d} fillRule={l.even ? 'evenodd' : undefined} style={{ animationDelay: `${0.15 + i * 0.09}s` }} />
          </g>
          <path className="pz-letter pz-face" d={l.d} fillRule={l.even ? 'evenodd' : undefined} style={{ animationDelay: `${0.15 + i * 0.09}s` }} />
        </g>
      ))}
    </svg>
  )
}

function Robo({ state }: { state: 'wave' | 'cheer' }) {
  return (
    <div className="robo pz-robo" data-state={state} aria-hidden>
      <span className="robo-3d"><RobotSvg /></span>
    </div>
  )
}

// Робот-ведущий в углу: на каждом слайде — своё действие (его настоящие анимации из портала) и реплика.
// На титуле, «Характере» и «Спасибо» свой робот уже есть — угловой там прячется.
const HOST: Partial<Record<Slide, string>> = {
  problem: 'dizzy', solution: 'cheer', day: 'walk', numbers: 'hack', vsk: 'read', arch: 'think',
  notify: 'wave', security: 'shy', offline: 'five', demo: 'point', qr: 'wave', next: 'cheer',
}
function HostRobot({ slide, text, k }: { slide: Slide; text: string; k: number }) {
  const state = HOST[slide]
  return (
    <div className="pz-host" data-on={state ? '' : undefined} aria-hidden>
      {state && (
        <div key={k} className="pz-host-in">
          <span className="pz-host-say">{text}</span>
          <div className="robo pz-host-robo" data-state={state}><span className="robo-3d"><RobotSvg /></span></div>
        </div>
      )}
    </div>
  )
}

// Курсор «соавтора» (как в совместных редакторах): стрелка своего цвета и подпись
function Cursor({ name, color }: { name: string; color: string }) {
  return (
    <span className="pz-cur" style={{ ['--c' as string]: color }}>
      <svg viewBox="0 0 16 20" aria-hidden><path d="M1 1 L1 16 L5 12 L8 19 L11 17.6 L8 11 L14 11 Z" fill="var(--c)" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" /></svg>
      <b>{name}</b>
    </span>
  )
}
const CURSORS = ['#2563EB', '#16A34A', '#D97706', '#DB2777']

// Финал «Спасибо!»: мини-история ~14 с. Конфетти с неба → буквы прыгают «желе» (как заставка NC) →
// у букв открываются глаза и смотрят на робота → робот пугается и мечется → буквы уходят → робот
// устаёт и засыпает → буквы возвращаются и догоняют → дружба → буквы на месте, большой залп конфетти.
// Движение — CSS (present.css, «Финал»); действия робота меняются по таймеру (его настоящие анимации).
const THANKS_K = 1.6 // темп финала (как --k в present.css): 1 = 14 с, 1.6 ≈ 22 с
const THANKS_ROBOT: [number, string][] = [
  [0, 'wave'], [5000, 'shy'], [5400, 'walk'], [7500, 'sad'], [8600, 'sleep'], [10700, 'dizzy'],
  [11500, 'five'], [12300, 'cheer'], [13500, 'dance'],
]
function ThanksScene({ title, sub }: { title: string; sub: string }) {
  const [robo, setRobo] = useState('wave')
  const [boom, setBoom] = useState(0)
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off'
    const ids = calm
      ? [setTimeout(() => setRobo('cheer'), 0)]
      : [...THANKS_ROBOT.map(([t, st]) => setTimeout(() => setRobo(st), t * THANKS_K)), setTimeout(() => setBoom(1), 13400 * THANKS_K), setTimeout(() => setBoom(2), 13900 * THANKS_K)]
    return () => ids.forEach(clearTimeout)
  }, [])
  const chars = Array.from(title)
  const mid = (chars.length - 1) / 2
  return (
    <div className="pz-center pz-ty">
      {/* конфетти падает с неба по всему экрану */}
      <div className="pz-rainfetti" aria-hidden>
        {Array.from({ length: 70 }, (_, i) => (
          <i key={i} style={{ left: `${fr(i, 7) * 100}%`, animationDelay: `${fr(i, 8) * 2.4}s`, animationDuration: `${3.2 + fr(i, 9) * 2}s`, ['--drift' as string]: i % 4 }} />
        ))}
      </div>
      <h1 className="pz-h1 pz-big pz-ty-title" aria-label={title}>
        {chars.map((ch, i) => (ch === ' '
          ? <span key={i} className="pz-ty-sp"> </span>
          : (
            <span key={i} className="pz-tl" style={{ ['--i' as string]: i, ['--c' as string]: i - mid }} aria-hidden>
              <span className="pz-tl-body">{ch}</span>
              <span className="pz-te"><i /><i /></span>
            </span>
          )))}
      </h1>
      <p className="pz-sub pz-ty-sub">{sub}</p>
      <div className="pz-ty-bot" aria-hidden>
        <div className="pz-ty-face">
          <div className="robo pz-ty-robo" data-state={robo}><span className="robo-3d"><RobotSvg /></span></div>
        </div>
      </div>
      {boom > 0 && <Confetti burst={boom} count={90} />}
    </div>
  )
}

// «Потоп функций»: переход с «Характера» на «Живой показ» — по экрану всё быстрее всплывают ярлыки
// с настоящими функциями портала, пока не перекроют всё; потом масса увеличивается, размывается и тает.
const FLOOD_N = 150
const FLOOD_MS = 2300 // через сколько под «потопом» уже открывается следующий слайд
const fr = (i: number, k: number) => ((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1 + 1) % 1 // повторяемая «случайность»
function Flood({ items }: { items: string[] }) {
  return (
    <div className="pz-flood" aria-hidden>
      {Array.from({ length: FLOOD_N }, (_, i) => (
        <span
          key={i}
          className={i % 6 === 0 ? 'pz-fl-acc' : undefined}
          style={{
            left: `${fr(i, 1) * 100}%`,
            top: `${fr(i, 2) * 100}%`,
            fontSize: `${12 + fr(i, 3) * 20}px`,
            ['--r' as string]: `${(fr(i, 4) - 0.5) * 24}deg`,
            // сначала редко, потом всё чаще (корень — ускорение)
            animationDelay: `${2.05 * Math.sqrt(i / FLOOD_N)}s`,
          }}
        >
          {items[i % items.length]}
        </span>
      ))}
    </div>
  )
}

// «Цифровой дождь»: колонки символов падают по всему слайду ~1,6 с и тают (цвет — из темы, --accent).
// Рисуется на canvas вне React-состояния; без анимаций (reduced motion / «Выкл») не показывается.
const RAIN_CHARS = '0123456789NARXOZ01ӘҒҚҢӨҰҮІ<>/{}'
function MatrixRain({ ms = 2200 }: { ms?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off') return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = (cv.width = cv.offsetWidth * dpr)
    const h = (cv.height = cv.offsetHeight * dpr)
    const size = 18 * dpr
    const cols = Math.ceil(w / size)
    const drops = Array.from({ length: cols }, () => -Math.random() * (h / size)) // колонки стартуют вразнобой
    const speed = Array.from({ length: cols }, () => 0.5 + Math.random() * 0.9)
    const style = getComputedStyle(cv)
    const accent = style.getPropertyValue('--accent').trim() || '#E11D48'
    const head = style.getPropertyValue('--fg').trim() || '#fff'
    ctx.font = `600 ${size}px ui-monospace, Menlo, monospace`
    const t0 = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const t = now - t0
      // след: каждый кадр чуть «стираем» прошлое — получаются хвосты
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.16)'
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
      const fade = t > ms * 0.55 ? Math.max(0, 1 - (t - ms * 0.55) / (ms * 0.45)) : 1 // под конец дождь редеет
      for (let c = 0; c < cols; c++) {
        const y = drops[c] * size
        if (y > 0 && Math.random() < fade + 0.05) {
          const ch = RAIN_CHARS[Math.floor(Math.random() * RAIN_CHARS.length)]
          ctx.fillStyle = accent
          ctx.globalAlpha = 0.85 * fade
          ctx.fillText(ch, c * size, y - size)
          ctx.fillStyle = head // яркая «голова» колонки
          ctx.globalAlpha = fade
          ctx.fillText(RAIN_CHARS[Math.floor(Math.random() * RAIN_CHARS.length)], c * size, y)
          ctx.globalAlpha = 1
        }
        drops[c] += speed[c]
        if (y > h && Math.random() > 0.96) drops[c] = 0
      }
      if (t < ms + 600) raf = requestAnimationFrame(frame)
      else ctx.clearRect(0, 0, w, h)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [ms])
  return <canvas ref={ref} className="pz-rain" aria-hidden />
}

// число «расшифровывается»: сначала мелькают случайные цифры, потом встаёт настоящее значение
function Stat({ n, plus, label, i, start = 0 }: { n: number; plus?: boolean; label: string; i: number; start?: number }) {
  const final = String(n)
  const [txt, setTxt] = useState(final.replace(/\d/g, '0'))
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off') {
      const id = setTimeout(() => setTxt(final), 0)
      return () => clearTimeout(id)
    }
    const t0 = performance.now() + start * 1000
    const done = 900 + i * 180 // когда число полностью встало
    const id = setInterval(() => {
      const t = performance.now() - t0
      if (t < 0) return
      const fixed = Math.floor((t / done) * final.length) // сколько цифр слева уже на месте
      if (t >= done) {
        setTxt(final)
        clearInterval(id)
        return
      }
      setTxt(final.split('').map((d, k) => (k < fixed ? d : String(Math.floor(Math.random() * 10)))).join(''))
    }, 55)
    return () => clearInterval(id)
  }, [final, i, start])
  return (
    <div className="pz-stat" style={{ animationDelay: `${start + i * 0.12}s` }}>
      <b>{txt}{plus ? '+' : ''}</b>
      <span>{label}</span>
    </div>
  )
}

export default function Present() {
  const { t } = useI18n()
  const tt = (k: string) => t(k as Key)
  const [cur, setCur] = useState(0)
  // уходящий слайд: тот же ключ, что был у него как у текущего — React не пересоздаёт его,
  // и его анимации не перезапускаются (раньше буквы NARXOZ начинали появляться заново, пока слайд уходил)
  const [prev, setPrev] = useState<{ i: number; k: number } | null>(null)
  const keyRef = useRef(0)
  const [curKey, setCurKey] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const [full, setFull] = useState(false)
  const [idle, setIdle] = useState(false)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const touch = useRef<number | null>(null)
  const [theme, setTheme] = useState<Theme>('night')
  // вступление «часы на бумаге: 00:05 → N:OW»; пока оно идёт, слайды не создаются (их анимации начнутся после)
  const [intro, setIntro] = useState(true) // слайдов ещё нет
  const [introShown, setIntroShown] = useState(true) // лист ещё на экране (переворачивается над первым слайдом)
  const introRef = useRef(true)
  // лист начал переворачиваться — под ним создаём первый слайд
  const revealIntro = useCallback(() => {
    introRef.current = false
    setIntro(false)
  }, [])
  // конец вступления (или пропустили)
  const endIntro = useCallback(() => {
    introRef.current = false
    setIntro(false)
    setIntroShown(false)
  }, [])
  useEffect(() => {
    // без движения — сразу к презентации
    const id = setTimeout(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off') endIntro()
    }, 0)
    return () => clearTimeout(id)
  }, [endIntro])

  // тема — из этого браузера; на время презентации прячем кнопки портала (html[data-present])
  useEffect(() => {
    const html = document.documentElement
    html.dataset.present = '1'
    const id = setTimeout(() => {
      try {
        const v = localStorage.getItem('pz-theme')
        if ((THEMES as readonly string[]).includes(v ?? '')) setTheme(v as Theme)
      } catch {}
    }, 0)
    return () => { clearTimeout(id); delete html.dataset.present }
  }, [])
  // фон самой страницы — в цвет презентации (во время вступления — цвет бумаги):
  // в новых iOS он просвечивает под полупрозрачной панелью Safari внизу
  useEffect(() => {
    const bg = intro ? '#ECE6DA' : theme === 'paper' ? '#F6F2EC' : theme === 'red' ? '#A90F28' : '#0B0B0F'
    document.documentElement.style.setProperty('--present-bg', bg)
    return () => {
      document.documentElement.style.removeProperty('--present-bg')
    }
  }, [theme, intro])
  const nextTheme = useCallback(() => {
    setTheme((th) => {
      const n = THEMES[(THEMES.indexOf(th) + 1) % THEMES.length]
      try { localStorage.setItem('pz-theme', n) } catch {}
      return n
    })
  }, [])

  const curRef = useRef(0)
  const [flood, setFlood] = useState(0) // >0 — идёт «потоп функций» (ключ для перезапуска)
  const flooding = useRef(false)
  // сам переход на слайд next (без «потопа»)
  const show = useCallback((next: number) => {
    const c = curRef.current
    if (next === c) return
    curRef.current = next
    setPrev({ i: c, k: keyRef.current })
    keyRef.current += 1 // новый ключ — новый слайд создаётся заново, его анимации проигрываются
    setCurKey(keyRef.current)
    setCur(next)
    setDir(next > c ? 1 : -1)
    clearTimeout(leaveTimer.current)
    leaveTimer.current = setTimeout(() => setPrev(null), 500) // уходящий слайд убираем после анимации
  }, [])
  const go = useCallback((to: number) => {
    const c = curRef.current
    const next = Math.max(0, Math.min(SLIDES.length - 1, to))
    if (next === c || flooding.current) return
    // с «Характера» вперёд — сначала «потоп функций», следующий слайд открывается под ним
    if (SLIDES[c] === 'robot' && next === c + 1
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.anim !== 'off') {
      flooding.current = true
      setFlood((f) => f + 1)
      setTimeout(() => {
        flooding.current = false
        show(next)
      }, FLOOD_MS)
      setTimeout(() => setFlood(0), FLOOD_MS + 900)
      return
    }
    show(next)
  }, [show])
  // выход: экран собирается обратно в портал (обратное «рассыпанию» при входе)
  const router = useRouter()
  const leaving = useRef(false)
  const exit = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    assembleTo(() => router.push('/dashboard'))
  }, [router])
  // вперёд с последнего слайда («Спасибо!») — тоже выход
  const step = useCallback((d: number) => {
    if (introRef.current) return endIntro() // во время вступления — пропустить его
    if (d > 0 && curRef.current === SLIDES.length - 1) return exit()
    go(curRef.current + d)
  }, [go, exit, endIntro])

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen().catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (introRef.current) { e.preventDefault(); endIntro(); return } // любая клавиша — пропустить вступление
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); step(1) }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); step(-1) }
      else if (e.key === 'Escape' && !document.fullscreenElement) exit() // в полноэкранном Esc сначала выходит из него
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(SLIDES.length - 1)
      else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') toggleFull()
      else if (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е') nextTheme()
    }
    const onFull = () => setFull(!!document.fullscreenElement)
    // подсказки и кнопки прячутся, если мышь не двигается 2,5 с
    const onMove = () => {
      setIdle(false)
      clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(() => setIdle(true), 2500)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFull)
    window.addEventListener('pointermove', onMove)
    onMove()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFull)
      window.removeEventListener('pointermove', onMove)
      clearTimeout(idleTimer.current)
      clearTimeout(leaveTimer.current)
    }
  }, [go, step, toggleFull, nextTheme, exit, endIntro])

  const body = (s: Slide) => {
    switch (s) {
      case 'title':
        return (
          <div className="pz-center">
            <Wordmark />
            <p className="pz-kicker pz-up" style={{ animationDelay: '.85s' }}>PORTAL</p>
            <h1 className="pz-h1"><Words text={tt('pz.s1_t')} delay={1} /></h1>
            <p className="pz-sub pz-up" style={{ animationDelay: '1.25s' }}>{tt('pz.s1_sub')}</p>
            <Robo state="wave" />
          </div>
        )
      case 'problem':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.s2_t')} delay={0.1} /></h2>
            <div className="pz-chaos">
              {(['journal', 'chats', 'paper', 'calls', 'board', 'wall'] as const).map((k, i) => (
                <span key={k} className="pz-chip pz-fly" style={{ ['--i' as string]: i, ['--r' as string]: `${CHAOS[i][2]}deg`, left: `${CHAOS[i][0]}%`, top: `${CHAOS[i][1]}%`, animationDelay: `${0.25 + i * 0.12}s` }}>
                  {tt(`pz.s2_${k}`)}
                </span>
              ))}
            </div>
            <p className="pz-sub pz-up" style={{ animationDelay: '1.6s' }}>{tt('pz.s2_sub')}</p>
          </div>
        )
      case 'solution':
        return (
          <div className="pz-center">
            <div className="pz-orbit-wrap">
              <div className="pz-orbit">
                {ROLES.map((e, i) => (
                  <span key={i} className="pz-role" style={{ ['--a' as string]: `${(i * 360) / ROLES.length}deg`, animationDelay: `${0.6 + i * 0.05}s` }}>
                    <span>{e}</span>
                  </span>
                ))}
              </div>
              <div className="pz-hub">
                <svg viewBox="0 0 192 200" className="pz-hub-n" aria-hidden><path d="M0 200V0h60l72 118V0h60v200h-60L60 82v118z" fill="#fff" /></svg>
              </div>
            </div>
            <h2 className="pz-h2"><Words text={tt('pz.s3_t')} delay={0.3} /></h2>
            <p className="pz-sub pz-up" style={{ animationDelay: '.5s' }}>{tt('pz.s3_sub')}</p>
          </div>
        )
      case 'day':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.d_t')} delay={0.1} /></h2>
            <div className="pz-day">
              <span className="pz-day-line" />
              <span className="pz-day-run" />
              {(['d1', 'd2', 'd3', 'd4', 'd5'] as const).map((k, i) => (
                <div key={k} className="pz-day-stop" style={{ ['--i' as string]: i }}>
                  <span className="pz-day-ico">{['🗓️', '✅', '🍽️', '📚', '🤖'][i]}</span>
                  <b>{['08:00', '10:30', '13:00', '15:00', '19:00'][i]}</b>
                  <span>{tt(`pz.${k}`)}</span>
                </div>
              ))}
            </div>
          </div>
        )
      case 'vsk':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.v_t')} delay={0.1} /></h2>
            <div className="pz-eq">
              {(['cur', 'srs', 'sros', 'ctrl'] as const).map((k, i) => (
                <span key={k} className="pz-eq-part" style={{ animationDelay: `${0.5 + i * 0.25}s` }}>
                  {i > 0 && <i className="pz-eq-op">+</i>}
                  <span className="pz-eq-box"><b>{[30, 20, 20, 30][i]}%</b><span>{tt(`pz.v_${k}`)}</span></span>
                </span>
              ))}
              <span className="pz-eq-part" style={{ animationDelay: '1.6s' }}><i className="pz-eq-op">=</i><span className="pz-eq-res">{tt('pz.v_res')}</span></span>
            </div>
            <div className="pz-gate pz-up" style={{ animationDelay: '2.1s' }}>
              <Lock size={20} /> {tt('pz.v_gate')}
            </div>
          </div>
        )
      case 'notify':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.n_t')} delay={0.1} /></h2>
            <div className="pz-fan">
              <div className="pz-fan-src"><span>{tt('pz.n_grade')}</span><b>88</b></div>
              {/* линии от карточки к трём каналам: сначала прорисовываются, потом по ним бегут импульсы */}
              <svg className="pz-fan-lines" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden>
                {[50, 150, 250].map((x, i) => (
                  <g key={x}>
                    <path className="pz-fan-path" d={`M150 0 C150 50 ${x} 50 ${x} 100`} pathLength={100} style={{ animationDelay: `${0.8 + i * 0.2}s` }} />
                    <path className="pz-fan-pulse" d={`M150 0 C150 50 ${x} 50 ${x} 100`} pathLength={100} style={{ animationDelay: `${1.6 + i * 0.35}s` }} />
                  </g>
                ))}
              </svg>
              <div className="pz-fan-row">
                {[
                  { icon: <Bell />, label: tt('pz.n_portal') },
                  { icon: <Send />, label: 'Telegram' },
                  { icon: <Smartphone />, label: tt('pz.n_phone') },
                ].map((c, i) => (
                  <div key={i} className="pz-chan" style={{ ['--i' as string]: i }}>
                    <span className="pz-chan-ico">{c.icon}<em>+1</em></span>
                    <small>{c.label}</small>
                  </div>
                ))}
              </div>
            </div>
            <p className="pz-sub pz-up" style={{ animationDelay: '2s' }}>{tt('pz.n_sub')}</p>
          </div>
        )
      case 'robot':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.r_t')} delay={0.1} /></h2>
            <div className="pz-char">
              <div className="robo pz-char-robo" data-state="dance" aria-hidden><span className="robo-3d"><RobotSvg /></span></div>
              {(['r1', 'r2', 'r3', 'r4', 'r5'] as const).map((k, i) => (
                <span key={k} className="pz-tag" style={{ ['--i' as string]: i }}>{tt(`pz.${k}`)}</span>
              ))}
            </div>
          </div>
        )
      case 'numbers':
        return (
          <>
            {/* сначала цифровой дождь, из него проявляются заголовок и карточки */}
            <MatrixRain />
            <div className="pz-center">
              <h2 className="pz-h2"><Words text={tt('pz.s4_t')} delay={1.2} /></h2>
              <div className="pz-stats">
                <Stat i={0} n={17} start={1.4} label={tt('pz.s4_roles')} />
                <Stat i={1} n={80} plus start={1.4} label={tt('pz.s4_pages')} />
                <Stat i={2} n={89} start={1.4} label={tt('pz.s4_migr')} />
                <Stat i={3} n={3} start={1.4} label={tt('pz.s4_langs')} />
                <Stat i={4} n={9} start={1.4} label={tt('pz.s4_audits')} />
              </div>
            </div>
          </>
        )
      case 'arch':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.s5_t')} delay={0.1} /></h2>
            <div className="pz-arch">
              <div className="pz-node" style={{ animationDelay: '.2s' }}><Smartphone /><b>{tt('pz.s5_client')}</b><span>PWA · ru/kk/en</span></div>
              <div className="pz-wire" style={{ animationDelay: '.5s' }}><i /><i /></div>
              <div className="pz-node" style={{ animationDelay: '.7s' }}><Globe /><b>Next.js 16</b><span>{tt('pz.s5_server')}</span></div>
              <div className="pz-wire" style={{ animationDelay: '1s' }}><i /><i /></div>
              <div className="pz-node pz-node-main" style={{ animationDelay: '1.2s' }}><Database /><b>Supabase</b><span>PostgreSQL · RLS · 2FA · Storage · Realtime</span></div>
            </div>
            <div className="pz-arch-bot pz-up" style={{ animationDelay: '1.6s' }}><Send size={18} /> {tt('pz.s5_bot')}</div>
          </div>
        )
      case 'security':
        return (
          <div className="pz-center pz-row">
            <div className="pz-rings" aria-hidden>
              <svg className="pz-ring-svg" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="49" pathLength={100} />
                <circle cx="50" cy="50" r="37" pathLength={100} />
                <circle cx="50" cy="50" r="25" pathLength={100} />
              </svg>
              <span className="pz-lock"><LockOpen className="pz-lock-open" /><Lock className="pz-lock-shut" /></span>
              <span className="pz-guest g1"><Cursor name={tt('pz.s8_director')} color="#7C3AED" /></span>
              <span className="pz-guest g2"><Cursor name={tt('pz.cur_nurse')} color="#0E7490" /></span>
            </div>
            <div className="pz-col">
              <h2 className="pz-h2"><Words text={tt('pz.s6_t')} delay={0.2} /></h2>
              <ul className="pz-list pz-typed-list">
                {(['l1', 'l2', 'l3', 'l4'] as const).map((k, i) => (
                  <li key={k} style={{ ['--d' as string]: `${0.7 + i * 0.95}s` }}>
                    <span className="pz-typed">{tt(`pz.s6_${k}`)}</span>
                    <Cursor name={tt(['pz.s8_student', 'pz.s8_teacher', 'pz.cur_deputy', 'pz.cur_robot'][i])} color={CURSORS[i]} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )
      case 'offline':
        return (
          <div className="pz-center">
            <div className="pz-net" aria-hidden>
              <span className="pz-cloud"><Cloud /></span>
              <span className="pz-lan"><Laptop /><i /><i /><i /></span>
              {[0, 1, 2, 3].map((i) => <span key={i} className="pz-phone" style={{ ['--i' as string]: i }}><Smartphone /></span>)}
            </div>
            <h2 className="pz-h2"><Words text={tt('pz.s7_t')} delay={0.3} /></h2>
            <p className="pz-sub pz-up" style={{ animationDelay: '.5s' }}>{tt('pz.s7_sub')}</p>
          </div>
        )
      case 'qr':
        // два QR-кода собираются из частиц: портал в интернете (Vercel) и в локальной сети (Docker)
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.qr_t')} delay={0.1} /></h2>
            <div className="pz-qrs">
              <div className="pz-qr pz-up" style={{ animationDelay: '.3s' }}>
                <QrAssemble text="https://narxoz-portal.vercel.app/" delay={0.5} />
                <b><Globe size={18} /> {tt('pz.qr_web')}</b>
                <code>narxoz-portal.vercel.app</code>
                <span>{tt('pz.qr_web_hint')}</span>
              </div>
              <div className="pz-qr pz-up" style={{ animationDelay: '.6s' }}>
                <QrAssemble text="https://narxoz.local:4443" delay={1.4} />
                <b><Laptop size={18} /> {tt('pz.qr_lan')}</b>
                <code>narxoz.local:4443</code>
                <span>{tt('pz.qr_lan_hint')}</span>
              </div>
            </div>
          </div>
        )
      case 'demo':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.s8_t')} delay={0.1} /></h2>
            <div className="pz-cards">
              {(['student', 'teacher', 'parent', 'services', 'director'] as const).map((k, i) => (
                <div key={k} className="pz-card" style={{ animationDelay: `${0.25 + i * 0.12}s` }}>
                  <span className="pz-card-e">{['🎓', '👩‍🏫', '👨‍👩‍👧', '🩺', '🏛️'][i]}</span>
                  <b>{tt(`pz.s8_${k}`)}</b>
                </div>
              ))}
            </div>
            <a href="/dashboard" target="_blank" rel="noopener" className="pz-cta pz-up" style={{ animationDelay: '1s' }} onClick={(e) => e.stopPropagation()}>
              {tt('pz.s8_open')} <ExternalLink size={18} />
            </a>
          </div>
        )
      case 'next':
        return (
          <div className="pz-center">
            <h2 className="pz-h2"><Words text={tt('pz.s9_t')} delay={0.1} /></h2>
            <div className="pz-road">
              <span className="pz-road-line" />
              {(['p1', 'p2', 'p3'] as const).map((k, i) => (
                <div key={k} className="pz-stop" style={{ animationDelay: `${0.5 + i * 0.45}s` }}>
                  <span className="pz-dot">{i + 1}</span>
                  <b>{tt(`pz.s9_${k}`)}</b>
                  <span>{tt(`pz.s9_${k}_d`)}</span>
                </div>
              ))}
            </div>
          </div>
        )
      case 'thanks':
        return (
          <ThanksScene title={tt('pz.s10_t')} sub={tt('pz.s10_sub')} />
        )
    }
  }

  return (
    <div
      className="pz"
      data-theme={theme}
      data-idle={idle || undefined}
      data-intro={intro || undefined}
      onClick={(e) => {
        // клик по пустому месту — следующий слайд (кнопки и ссылки работают как обычно)
        if ((e.target as HTMLElement).closest('a, button')) return
        step(1)
      }}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return
        const dx = e.changedTouches[0].clientX - touch.current
        touch.current = null
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1)
      }}
    >
      <div className="pz-bg" aria-hidden>
        {[1, 2, 3, 4, 5].map((b) => (
          // на каждом слайде облако переезжает на новое место (плавно) — фон «перемешивается» вместе со слайдами
          <span key={b} className="pz-blob-at" style={{ translate: `${Math.round(Math.sin(cur * 1.7 + b * 2.1) * 16)}vw ${Math.round(Math.cos(cur * 1.3 + b * 1.4) * 14)}vh` }}>
            <span className={`pz-blob b${b}`} />
          </span>
        ))}
        <span className="pz-grid" />
      </div>

      {introShown && <Countdown onReveal={revealIntro} onDone={endIntro} slogan={tt('pz.slogan')} />}
      {!intro && prev !== null && (
        <section key={`s${prev.i}-${prev.k}`} className="pz-slide pz-leave" data-dir={dir} aria-hidden>
          {body(SLIDES[prev.i])}
        </section>
      )}
      {!intro && (
        <section key={`s${cur}-${curKey}`} className="pz-slide pz-enter" data-dir={dir} aria-live="polite">
          {body(SLIDES[cur])}
        </section>
      )}

      {!intro && <HostRobot slide={SLIDES[cur]} text={HOST[SLIDES[cur]] ? tt(`pz.rb_${SLIDES[cur]}`) : ''} k={curKey} />}
      {flood > 0 && <Flood key={flood} items={tt('pz.flood').split('|')} />}

      <nav className="pz-bar" aria-label={tt('pz.nav')}>
        <button type="button" onClick={() => step(-1)} disabled={cur === 0} aria-label={tt('pz.prev')}><ChevronLeft size={20} /></button>
        <span className="pz-count">{cur + 1} / {SLIDES.length}</span>
        <button type="button" onClick={() => step(1)} disabled={cur === SLIDES.length - 1} aria-label={tt('pz.next')}><ChevronRight size={20} /></button>
        <button type="button" onClick={nextTheme} aria-label={tt('pz.theme')} title={tt('pz.theme')}><Palette size={17} /> {tt(`pz.th_${theme}`)}</button>
        <button type="button" onClick={toggleFull} aria-label={tt('pz.full')}>{full ? <Minimize size={18} /> : <Maximize size={18} />}</button>
        <button type="button" onClick={exit} aria-label={tt('pz.exit')} title={tt('pz.exit')}><X size={18} /></button>
      </nav>
      <div className="pz-progress" aria-hidden><span style={{ width: `${((cur + 1) / SLIDES.length) * 100}%` }} /></div>
    </div>
  )
}
