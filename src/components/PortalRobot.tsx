'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

// Робот-талисман портала (тот же, что на экране «Нет связи», только объёмный).
//   mode="hide"   — главная: приходит, прячется за карточками, стесняется, если к нему подвести курсор
//                   или нажать; потом осторожно выглядывает и иногда перебегает к другой карточке.
//   mode="stroll" — профиль: просто гуляет вдоль низа экрана, иногда останавливается и машет.
//   ai=true       — роль с доступом к ИИ: по нажатию робот спрашивает «Нужна помощь?» и ведёт в /ai.
//                   Прятки остаются: от курсора убегает дважды, на третий раз «сдаётся» — «Ты меня нашёл!» —
//                   и стоит на месте, чтобы на него можно было нажать. Перебежал к другой карточке — игра заново.
//                   Ответили «Нет» — следующие нажатия снова про прятки, а на 5-е он опять предложит помощь.
// Не показывается, если анимации выключены кнопкой или в настройках системы.

type Mode = 'hide' | 'stroll'
type RState = 'wait' | 'enter' | 'walk' | 'peek' | 'shy' | 'wave' | 'pause'
type Brain = { x: number; y: number; tx: number; ty: number; dir: 1 | -1; look: number; state: RState; after: RState; until: number; spot: Spot | null; spots: Spot[]; last: number; nextMove: number }
type Spot = { x: number; y: number; hideX: number; dir: 1 | -1 }

const W = 84 // ширина робота, px
const H = 112
const SPEED = 95 // px/с при ходьбе

function animOff() {
  if (typeof window === 'undefined') return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  try {
    return localStorage.getItem('portal-anim') === 'off'
  } catch {
    return false
  }
}

export function RobotSvg() {
  return (
    <svg viewBox="0 0 120 160" width={W} height={H} aria-hidden className="robo-svg">
      <defs>
        <linearGradient id="roboShell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".55" stopColor="#F1EEE9" />
          <stop offset="1" stopColor="#CFC9C1" />
        </linearGradient>
        <linearGradient id="roboDepth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B9B3AB" />
          <stop offset="1" stopColor="#8C877F" />
        </linearGradient>
        <linearGradient id="roboVisor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34312E" />
          <stop offset="1" stopColor="#121110" />
        </linearGradient>
        <linearGradient id="roboLimb" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4B4843" />
          <stop offset=".5" stopColor="#2A2826" />
          <stop offset="1" stopColor="#1C1B1A" />
        </linearGradient>
        <radialGradient id="roboGlow">
          <stop offset="0" stopColor="#FF6B81" />
          <stop offset=".55" stopColor="#E11D48" />
          <stop offset="1" stopColor="#E11D48" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* тень на полу */}
      <ellipse className="robo-shadow" cx="60" cy="154" rx="30" ry="5" />

      {/* ноги */}
      <g className="robo-leg robo-leg-l"><rect x="43" y="120" width="13" height="30" rx="6.5" fill="url(#roboLimb)" /><rect x="40" y="144" width="19" height="8" rx="4" fill="#1C1B1A" /></g>
      <g className="robo-leg robo-leg-r"><rect x="64" y="120" width="13" height="30" rx="6.5" fill="url(#roboLimb)" /><rect x="61" y="144" width="19" height="8" rx="4" fill="#1C1B1A" /></g>

      <g className="robo-torso">
        {/* руки */}
        <g className="robo-arm robo-arm-l"><rect x="20" y="88" width="11" height="30" rx="5.5" fill="url(#roboLimb)" /><circle cx="25.5" cy="119" r="6" fill="#C41230" /></g>
        <g className="robo-arm robo-arm-r"><rect x="89" y="88" width="11" height="30" rx="5.5" fill="url(#roboLimb)" /><rect className="robo-finger" x="92.5" y="121" width="4" height="10" rx="2" fill="#C41230" /><circle cx="94.5" cy="119" r="6" fill="#C41230" /></g>

        {/* корпус: «толщина» сбоку + светлая передняя грань = объём */}
        <rect className="robo-depth" x="33" y="84" width="56" height="42" rx="15" fill="url(#roboDepth)" />
        <rect x="30" y="82" width="56" height="42" rx="15" fill="url(#roboShell)" />
        <ellipse cx="44" cy="90" rx="10" ry="4" fill="#fff" opacity=".8" />
        <circle className="robo-core" cx="58" cy="104" r="7" fill="url(#roboGlow)" />
        <circle cx="58" cy="104" r="3" fill="#FFE4E8" />

        {/* шея */}
        <rect x="51" y="74" width="16" height="10" rx="4" fill="#4B4843" />

        <g className="robo-head">
          {/* пар из ушей — когда злится */}
          <g className="robo-steam" fill="#fff" stroke="#D6D1CA" strokeWidth="1.5">
            <circle cx="12" cy="30" r="5" />
            <circle cx="108" cy="30" r="5" />
            <circle cx="8" cy="20" r="3.5" />
            <circle cx="112" cy="20" r="3.5" />
          </g>
          {/* антенна */}
          <path d="M60 22 V9" stroke="#4B4843" strokeWidth="3.5" strokeLinecap="round" />
          <circle className="robo-bulb" cx="60" cy="8" r="6" fill="url(#roboGlow)" />
          {/* уши */}
          <rect x="11" y="40" width="10" height="22" rx="5" fill="#C41230" />
          <rect x="99" y="40" width="10" height="22" rx="5" fill="#A30F27" />
          {/* голова: тёмная «толщина» позади и светлая передняя грань */}
          <rect className="robo-depth robo-head-depth" x="22" y="24" width="80" height="54" rx="22" fill="url(#roboDepth)" />
          <rect x="17" y="20" width="80" height="54" rx="22" fill="url(#roboShell)" />
          <ellipse cx="36" cy="27" rx="13" ry="4.5" fill="#fff" opacity=".9" />
          {/* стекло-визор с глазами */}
          <g className="robo-visor">
            <rect x="26" y="32" width="62" height="32" rx="13" fill="url(#roboVisor)" />
            <path d="M31 37 q12 -4 26 -2" stroke="#fff" strokeOpacity=".22" strokeWidth="3" fill="none" strokeLinecap="round" />
            <g className="robo-eyes">
              <g className="robo-eyes-open">
                <ellipse cx="45" cy="48" rx="6" ry="7" fill="url(#roboGlow)" />
                <ellipse cx="69" cy="48" rx="6" ry="7" fill="url(#roboGlow)" />
                <circle cx="46.5" cy="45.5" r="1.8" fill="#fff" />
                <circle cx="70.5" cy="45.5" r="1.8" fill="#fff" />
              </g>
              {/* смущённые глаза ^ ^ */}
              <g className="robo-eyes-shy" fill="none" stroke="#FF6B81" strokeWidth="3" strokeLinecap="round">
                <path d="M39 50 l6 -6 l6 6" />
                <path d="M63 50 l6 -6 l6 6" />
              </g>
            </g>
            {/* улыбка — видна только в жестах «привет» и «смотри» */}
            <path className="robo-mouth" d="M50 56 q7 6 14 0" stroke="#FF6B81" strokeWidth="3" strokeLinecap="round" fill="none" />
            {/* румянец */}
            <ellipse className="robo-blush" cx="33" cy="57" rx="5" ry="2.6" fill="#FF8FA3" />
            <ellipse className="robo-blush" cx="81" cy="57" rx="5" ry="2.6" fill="#FF8FA3" />
            {/* злые брови (видны только когда робот сердится) */}
            <g className="robo-brows" stroke="#FF6B81" strokeWidth="3.4" strokeLinecap="round">
              <path d="M37 37 l14 5" />
              <path d="M77 37 l-14 5" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  )
}

export default function PortalRobot({ mode, ai = false }: { mode: Mode; ai?: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  // пузырь «Нужна помощь?» (кнопки внутри, поэтому отдельно от обычной реплики)
  const [help, setHelp] = useState<{ x: number; y: number; below: boolean } | null>(null)
  const helpOpen = useRef(false)
  const hinted = useRef(false)
  const escapes = useRef(0) // сколько раз уже спрятался от курсора на этом месте
  // ответили «Нет» — дальше по нажатию снова прятки; на 5-е нажатие опять спросит про помощь
  const declined = useRef(false)
  const pokes = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  const [away, setAway] = useState(false)
  // реплика рисуется поверх всего (в body), иначе её закрыли бы карточки, за которыми прячется робот
  const [bubble, setBubble] = useState<{ text: string; x: number; y: number } | null>(null)
  const st = useRef<Brain>({
    x: -W - 20, y: 0, tx: 0, ty: 0, dir: 1, look: 0, state: 'wait', after: 'peek',
    until: 0, spot: null, spots: [], last: 0, nextMove: 0,
  })

  // показывать ли вообще (анимации включены)
  useEffect(() => {
    const read = () => setOn(!animOff())
    read()
    window.addEventListener('portal-anim-change', read)
    return () => window.removeEventListener('portal-anim-change', read)
  }, [])

  // пока обиженный робот стоит у кнопки анимации, этот прячется, чтобы не было двух роботов
  useEffect(() => {
    const f = (e: Event) => setAway(!!(e as CustomEvent<boolean>).detail)
    window.addEventListener('robo-guard', f)
    return () => window.removeEventListener('robo-guard', f)
  }, [])

  const say = useCallback(
    (keys: string[]) => {
      const k = keys[Math.floor(Math.random() * keys.length)]
      const r = root.current?.getBoundingClientRect()
      if (!r) return
      setBubble({ text: t(k as Parameters<typeof t>[0]), x: Math.min(Math.max(r.left + r.width / 2, 90), window.innerWidth - 90), y: Math.max(r.top + 6, 48) })
      setTimeout(() => setBubble(null), 2600)
    },
    [t],
  )

  const sayRef = useRef(say)
  useEffect(() => {
    sayRef.current = say
  }, [say])

  // пузырь помощи: закрыть по Esc или по нажатию мимо
  const closeHelp = useCallback(() => {
    helpOpen.current = false
    setHelp(null)
  }, [])
  useEffect(() => {
    if (!help) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeHelp()
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement
      if (!el.closest('.robo-help') && !el.closest('.robo-hit')) closeHelp()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    const tm = setTimeout(closeHelp, 12000)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
      clearTimeout(tm)
    }
  }, [help, closeHelp])

  // места, где можно спрятаться: края карточек на главной
  const findSpots = useCallback((): Spot[] => {
    const el = root.current
    const stage = el?.parentElement
    if (!el || !stage) return []
    const sr = stage.getBoundingClientRect()
    const cards = Array.from(stage.querySelectorAll<HTMLElement>('[class*="rounded"]')).filter((c) => {
      if (c.closest('.robo')) return false
      const r = c.getBoundingClientRect()
      const bg = getComputedStyle(c).backgroundColor
      return r.width >= 150 && r.height >= 64 && r.height <= 520 && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'
    })
    const spots: Spot[] = []
    for (const c of cards) {
      const r = c.getBoundingClientRect()
      const y = r.bottom - sr.top - H + 6 // стоит на уровне низа карточки
      if (y < 0) continue
      // выглядывает из-за правого края / из-за левого края
      spots.push({ x: r.right - sr.left - W * 0.42, y, hideX: r.right - sr.left - W * 0.95, dir: 1 })
      if (r.left - sr.left > W * 0.5) spots.push({ x: r.left - sr.left - W * 0.58, y, hideX: r.left - sr.left - W * 0.05, dir: -1 })
    }
    return spots.slice(0, 14)
  }, [])

  useEffect(() => {
    if (!on) return
    const el = root.current
    if (!el) return
    const s = st.current
    let raf = 0
    let alive = true
    let px = -9999
    let py = -9999

    const vw = () => window.innerWidth
    const groundY = () => window.innerHeight - H - 6

    const pickSpot = () => {
      s.spots = findSpots()
      if (!s.spots.length) return null
      const others = s.spots.filter((p) => p !== s.spot)
      return others[Math.floor(Math.random() * others.length)] || s.spots[0]
    }

    const goto = (x: number, y: number, next: RState) => {
      s.tx = x
      s.ty = y
      s.state = 'walk'
      s.until = 0
      s.after = next
      s.dir = x >= s.x ? 1 : -1
    }

    // старт: до выхода робот стоит за краем и никуда не идёт
    s.state = 'wait'
    if (mode === 'hide') {
      setTimeout(() => {
        const all = findSpots()
        if (!all.length || !alive) return
        // приходит справа, из-за края колонки, и сразу прячется за ближайшую карточку
        const right = all.filter((p) => p.dir === 1)
        const sp = (right.length ? right : all)[Math.floor(Math.random() * Math.min(2, (right.length ? right : all).length))]
        s.spots = all
        s.spot = sp
        s.x = (el.parentElement?.clientWidth ?? window.innerWidth) + 24
        s.y = sp.y
        goto(sp.x, sp.y, 'peek')
      }, 1200)
    } else {
      s.x = -W - 10
      s.y = groundY()
      goto(40 + Math.random() * (vw() - W - 80), groundY(), 'pause')
    }

    let sr = el.parentElement?.getBoundingClientRect() ?? new DOMRect()
    const updSr = () => {
      if (mode === 'hide') sr = el.parentElement?.getBoundingClientRect() ?? sr
    }
    const srTimer = setInterval(updSr, 700)
    window.addEventListener('scroll', updSr, { passive: true, capture: true })

    const onMove = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
    }
    window.addEventListener('pointermove', onMove, { passive: true })

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (document.hidden) return
      const dt = Math.min(0.05, (now - (s.last || now)) / 1000)
      s.last = now
      if (s.state === 'wait') return
      const ox = mode === 'hide' ? sr.left : 0
      const oy = mode === 'hide' ? sr.top : 0
      const cx = ox + s.x + W / 2
      const cy = oy + s.y + H * 0.35

      // глаза и голова следят за курсором
      const target = px > -999 ? Math.max(-1, Math.min(1, (px - cx) / 260)) : Math.sin(now / 1700) * 0.6
      s.look += (target - s.look) * Math.min(1, dt * 6)

      // смущение: курсор слишком близко (на главной)
      if (!helpOpen.current && mode === 'hide' && (s.state === 'peek' || s.state === 'pause') && s.spot && Math.hypot(px - cx, py - cy) < 120) {
        const caught = ai && escapes.current >= 2
        s.state = 'shy'
        s.until = now + (caught ? 1600 : 2600)
        if (caught) {
          // сдался: смущается на месте и ждёт нажатия
          s.tx = s.x
          if (!hinted.current) {
            hinted.current = true
            sayRef.current(['robo.found'])
          }
        } else {
          s.tx = s.spot.hideX
          escapes.current++
        }
      }
      // пока открыт пузырь помощи — стоит и машет, никуда не уходит
      if (helpOpen.current) {
        s.state = 'wave'
        s.until = now + 1000
        s.nextMove = now + 6000
      }

      if (s.state === 'walk' || s.state === 'enter' || s.state === 'shy') {
        const dx = s.tx - s.x
        const dy = s.ty - s.y
        const dist = Math.hypot(dx, dy)
        const sp = (s.state === 'shy' ? SPEED * 2.2 : SPEED) * dt
        if (dist > 1) {
          s.x += (dx / dist) * Math.min(sp, dist)
          s.y += (dy / dist) * Math.min(sp, dist)
          if (s.state !== 'shy') s.dir = dx >= 0 ? 1 : -1
        } else if (s.state === 'walk' || s.state === 'enter') {
          s.state = s.after
          s.until = now + 2500 + Math.random() * 3000
          s.nextMove = now + 9000 + Math.random() * 9000
          if (s.state === 'peek' && s.spot) s.dir = s.spot.dir
        }
        if (s.state === 'shy' && now > s.until && s.spot) {
          // осторожно выглядывает обратно
          s.state = 'walk'
          s.tx = s.spot.x
          s.ty = s.spot.y
          s.after = 'peek'
        }
      } else if (mode === 'hide' && s.state === 'peek' && now > s.nextMove) {
        const sp = pickSpot()
        if (sp) {
          s.spot = sp
          escapes.current = 0 // новое укрытие — прятки заново
          hinted.current = false
          goto(sp.x, sp.y, 'peek')
        }
      } else if (mode === 'stroll' && (s.state === 'pause' || s.state === 'wave') && now > s.until) {
        goto(20 + Math.random() * (vw() - W - 40), groundY(), Math.random() < 0.3 ? 'wave' : 'pause')
      }

      const walking = s.state === 'walk' || s.state === 'enter' || (s.state === 'shy' && Math.abs(s.tx - s.x) > 1)
      el.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`
      el.style.setProperty('--look', (s.look * (s.dir === -1 ? -1 : 1)).toFixed(3))
      el.dataset.dir = s.dir === -1 ? 'l' : 'r'
      el.dataset.state = s.state === 'enter' ? 'walk' : walking ? 'walk' : s.state
    }
    raf = requestAnimationFrame(frame)

    let lastW = window.innerWidth
    const onResize = () => {
      updSr()
      if (mode === 'hide') {
        if (s.state === 'wait') return
        const spots = findSpots()
        if (!spots.length) return
        s.spots = spots
        const cur = s.spot
        const near = cur ? spots.reduce((a, b) => (Math.hypot(b.x - cur.x, b.y - cur.y) < Math.hypot(a.x - cur.x, a.y - cur.y) ? b : a)) : spots[0]
        const moved = !cur || Math.abs(near.x - cur.x) > 2 || Math.abs(near.y - cur.y) > 2
        s.spot = near
        if (moved && window.innerWidth !== lastW) goto(near.x, near.y, 'peek')
        else if (moved && (s.state === 'peek' || s.state === 'pause')) {
          s.x = near.x
          s.y = near.y
        } else if (s.state === 'walk') {
          s.tx = near.x
          s.ty = near.y
        }
        lastW = window.innerWidth
      } else {
        s.y = groundY()
        s.ty = groundY()
        s.x = Math.min(s.x, vw() - W - 10)
      }
    }
    window.addEventListener('resize', onResize)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', updSr, { capture: true })
      clearInterval(srTimer)
    }
  }, [on, mode, ai, findSpots])

  if (!on) return null

  // нажали на робота
  function poke() {
    const s = st.current
    if (ai && declined.current) {
      pokes.current++
      if (pokes.current >= 5) {
        declined.current = false
        pokes.current = 0
      }
    }
    if (ai && !declined.current) {
      if (helpOpen.current) return closeHelp()
      const r = root.current?.getBoundingClientRect()
      if (!r) return
      setBubble(null)
      helpOpen.current = true
      s.state = 'wave'
      s.until = performance.now() + 1000
      if (mode === 'hide' && s.spot) {
        // выходит из-за карточки, чтобы его было видно рядом с вопросом
        s.tx = s.x
        s.ty = s.y
      }
      // пузырь над роботом, а если сверху мало места — под ним
      const below = r.top < 200
      setHelp({ x: Math.min(Math.max(r.left + r.width / 2, 162), window.innerWidth - 162), y: below ? r.bottom + 10 : r.top + 4, below })
      return
    }
    if (mode === 'hide' && s.spot) {
      say(['robo.shy1', 'robo.shy2', 'robo.shy3', 'robo.shy4'])
      s.state = 'shy'
      s.until = performance.now() + 3200
      s.tx = s.spot.hideX
    } else {
      say(['robo.hi1', 'robo.hi2', 'robo.hi3'])
      s.state = 'wave'
      s.until = performance.now() + 2200
    }
  }

  return (
    <div
      ref={root}
      className={`robo robo-${mode}${away ? ' robo-away' : ''}`}
      style={{ position: mode === 'hide' ? 'absolute' : 'fixed', left: 0, top: 0, width: W, height: H, transform: `translate3d(${-W - 40}px, 0, 0)` }}
    >
      <button type="button" className="robo-hit" onClick={poke} aria-label={ai ? t('robo.help_q') : t('robo.label')} aria-expanded={ai ? !!help : undefined}>
        <span className="robo-3d">
          <RobotSvg />
        </span>
      </button>
      {bubble && createPortal(<span className="robo-bubble" style={{ left: bubble.x, top: bubble.y }}>{bubble.text}</span>, document.body)}
      {help &&
        createPortal(
          <div className="robo-help" data-below={help.below || undefined} style={{ left: help.x, top: help.y }} role="dialog" aria-label={t('robo.help_q')}>
            <p className="robo-help-q">{t('robo.help_q')}</p>
            <p className="robo-help-d">{t('robo.help_d')}</p>
            <div className="robo-help-row">
              <button
                type="button"
                className="robo-help-yes"
                autoFocus
                onClick={() => {
                  closeHelp()
                  router.push('/ai')
                }}
              >
                <Sparkles size={15} /> {t('robo.help_yes')}
              </button>
              <button
                type="button"
                className="robo-help-no"
                onClick={() => {
                  closeHelp()
                  declined.current = true
                  pokes.current = 0
                  say(['robo.help_bye'])
                }}
              >
                {t('robo.help_no')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
