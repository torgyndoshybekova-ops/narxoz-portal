'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { RobotSvg } from '@/components/PortalRobot'

// Подсказка на входе и регистрации — без слов: робот выглядывает из-за левого края экрана у логотипа,
// улыбается и пальчиком показывает «нажми на логотип». Появляется каждые 10 с и через 5 с уходит.
// Когда логотип нажали — после закрытия окна робот последний раз выглядывает, смотрит вправо-влево
// и уходит насовсем (запоминаем в localStorage).
type Phase = 'hidden' | 'peek' | 'greet' | 'point' | 'look' | 'leave'
const W = 84
const H = 112
const DONE_KEY = 'nx-logo-hint-done'
const GAP = 10000 // пауза между появлениями

function isDone() {
  try { return localStorage.getItem(DONE_KEY) === '1' } catch { return false }
}

export default function LogoRobotHint({ target, opened, clicked }: { target: React.RefObject<HTMLElement | null>; opened: boolean; clicked: boolean }) {
  const [pos, setPos] = useState<{ left: number; top: number; s: number } | null>(null)
  const [phase, setPhase] = useState<Phase>('hidden')
  // поправка по реальному замеру головы (null — ещё не мерили)
  const [fix, setFix] = useState<number | null>(null)
  // уже нажимали раньше — больше не показываемся; нажали сейчас — прощальный выход
  const [done, setDone] = useState(isDone)
  const stage: 'loop' | 'bye' | 'done' = done ? 'done' : clicked ? 'bye' : 'loop'

  // где стоит логотип: голова робота — сразу слева от логотипа (не перекрывает его), тело — за краем экрана
  // координаты — от начала страницы (position: absolute), поэтому при прокрутке робот едет вместе с логотипом
  useEffect(() => {
    let lastW = 0
    const place = () => {
      // на телефоне при прокрутке прячется/показывается адресная строка — меняется только высота окна;
      // это не повод заново всё мерить и перезапускать анимацию (из-за этого робот «глючил»)
      if (window.innerWidth === lastW) return
      lastW = window.innerWidth
      const r = target.current?.getBoundingClientRect()
      if (!r || !r.width) return setPos(null)
      // размер — под высоту логотипа (голова ≈ как логотип), на телефоне ещё меньше
      const narrow = window.innerWidth < 640
      const sc = narrow ? 0.42 : 0.55
      const sw = W * sc
      const sh = H * sc
      // примерное место; точно доводим замером головы (см. ниже), чтобы не налезала на логотип
      setFix(null)
      setPos({ left: r.left + window.scrollX - sw - 6, top: r.top + window.scrollY + r.height / 2 - sh * 0.5, s: sc })
    }
    const id = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('resize', place)
    }
  }, [target])

  // невидимая «примерка» в позе наклона: меряем, где голова, и сдвигаем так, чтобы до логотипа оставался зазор 6px
  useEffect(() => {
    if (!pos || fix !== null) return
    const id = requestAnimationFrame(() => {
      const head = document.querySelector('.logo-hint-probe .robo-head')?.getBoundingClientRect()
      const el = target.current
      const logo = (el?.querySelector('img, svg') ?? el)?.getBoundingClientRect()
      setFix(head && logo ? Math.min(0, logo.left - 6 - head.right) : 0)
    })
    return () => cancelAnimationFrame(id)
  }, [pos, fix, target])

  useEffect(() => {
    if (!pos || fix === null || stage === 'done') return
    const html = document.documentElement
    if (html.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (stage === 'bye' && opened) return // ждём, пока закроют окно

    const timers: ReturnType<typeof setTimeout>[] = [setTimeout(() => setPhase('hidden'), 0)]
    const run = (steps: [Phase, number][], start: number, end?: () => void) => {
      let at = start
      for (const [p, wait] of steps) {
        at += wait
        timers.push(setTimeout(() => setPhase(p), at))
      }
      timers.push(setTimeout(() => { setPhase('hidden'); end?.() }, at + 900))
    }

    if (stage === 'bye') {
      // выглянул → посмотрел вправо и влево → ушёл навсегда
      run([['peek', 500], ['look', 800], ['leave', 2600]], 0, () => {
        try { localStorage.setItem(DONE_KEY, '1') } catch {}
        setDone(true)
      })
    } else {
      // 5 секунд на виду: выглянул → улыбнулся → показал пальчиком → ушёл; потом пауза 10 с — и снова
      const show: [Phase, number][] = [['peek', 0], ['greet', 800], ['point', 1000], ['greet', 1700], ['leave', 1500]]
      const first = html.dataset.splash === 'play' ? 6800 : 1500
      const cycle = () => {
        run(show, 0, () => timers.push(setTimeout(cycle, GAP)))
      }
      timers.push(setTimeout(cycle, first))
    }
    return () => timers.forEach(clearTimeout)
  }, [pos, fix, stage, opened])

  if (!pos || opened || stage === 'done') return null
  const probe = fix === null

  return createPortal(
    <div className={probe ? 'logo-hint logo-hint-probe' : 'logo-hint'} data-phase={probe ? 'greet' : phase} style={{ left: pos.left + (fix ?? 0), top: pos.top, width: W * pos.s, height: H * pos.s }} aria-hidden="true">
      <div className="logo-hint-lean">
        <div className="robo" data-state={probe ? 'greet' : phase === 'point' ? 'point' : phase === 'greet' ? 'greet' : 'peek'} data-dir="r"
          style={{ width: W, height: H, transform: `scale(${pos.s})`, transformOrigin: '0 0' }}>
          <span className="robo-3d">
            <RobotSvg />
          </span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
