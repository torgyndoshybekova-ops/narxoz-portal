'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { ArrowLeft, Mail, MapPin, Phone } from 'lucide-react'
import { COLLEGE } from '@/lib/college'
import CollegeSocials from '@/components/CollegeSocials'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { useOnlineCount } from '@/lib/presence'
import { RobotSvg } from '@/components/PortalRobot'
import { IntroRoles } from '@/components/IntroInfo'

// Экран-заставка «Чистый лист»: логотип улетает в центр, белый круг закрывает портал,
// буквы NARXOZ падают по очереди, буква O становится глазом и выкатывает второй — 👀.
type Rect = { left: number; top: number; width: number; height: number }
type Phase = 'enter' | 'shown' | 'leave'

const RED = '#CC222D' // цвет из файла логотипа
const INK = '#1C1B1A'
// Координаты букв в public/narxoz-logo.png (870×265). ml — отступ от предыдущей буквы.
const LOGO_Y0 = 8
// место под второй глаз: ширина глаза 146 + зазор 14
const EYE2 = 160
const SLICES: { ch: string; x0: number; x1: number; y1: number; ml: number; clip?: string }[] = [
  { ch: 'N', x0: 10, x1: 135, y1: 180, ml: 0 },
  { ch: 'A', x0: 151, x1: 299, y1: 180, ml: 16 },
  { ch: 'R', x0: 316, x1: 438, y1: 180, ml: 17 },
  // X с хвостом под строку; обрезаем ногу R слева и букву L из «PORTAL» снизу
  { ch: 'X', x0: 430, x1: 624, y1: 242, ml: -8, clip: 'polygon(0 0, 79% 0, 79% 72.5%, 100% 72.5%, 100% 100%, 46.4% 100%, 46.4% 74.1%, 7.2% 74.1%)' },
  { ch: 'O', x0: 584, x1: 730, y1: 180, ml: -40 },
  { ch: 'Z', x0: 742, x1: 860, y1: 180, ml: 12 },
]

export default function NarxozIntro({ from, onClose, guide = false }: { from: Rect; onClose: () => void; guide?: boolean }) {
  const { t } = useI18n()
  const online = useOnlineCount()
  const [phase, setPhase] = useState<Phase>('enter')
  const [flying, setFlying] = useState(false) // логотип в центре
  const [eyes, setEyes] = useState(false) // второй глаз выкатился
  const [logoOn, setLogoOn] = useState(true) // картинка логотипа видна (во время полёта)
  const [blink, setBlink] = useState(false)
  const [look, setLook] = useState({ x: 0, y: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const lastMove = useRef(0)
  const reduced = useRef(false)
  // робот выходит снизу, просит «не подсматривать», глаза следят за ним; через 10 секунд уходит
  const [bot, setBot] = useState<{ x: number; phase: 'in' | 'here' | 'out'; ms: number } | null>(null)
  const botEl = useRef<HTMLDivElement>(null)
  const botOn = useRef(false)

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const cx = from.left + from.width / 2
  const cy = from.top + from.height / 2
  const scale = Math.min(3.2, (vw * 0.55) / from.width)
  // масштаб букв: 1 = пиксель исходного логотипа; в режиме подсказки надпись меньше, чтобы ниже поместилась инструкция
  const k = guide ? Math.min(0.72, (vw * 0.82) / 1030) : Math.min(1.15, (vw * 0.86) / 1030)
  const dx = vw / 2 - cx
  const dy = vh / 2 - 40 - cy

  // ход анимации появления
  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off'
    document.documentElement.classList.add('intro-open')
    const r1 = requestAnimationFrame(() => requestAnimationFrame(() => setFlying(true)))
    const t1 = setTimeout(() => {
      setPhase('shown')
      setLogoOn(false)
    }, reduced.current ? 50 : 750)
    // круг полностью закрыл экран — портал под ним можно не рисовать
    const t0 = setTimeout(() => document.documentElement.classList.add('intro-covered'), reduced.current ? 50 : 850)
    const t2 = setTimeout(() => setEyes(true), reduced.current ? 100 : 1900)
    return () => {
      cancelAnimationFrame(r1)
      clearTimeout(t0)
      clearTimeout(t1)
      clearTimeout(t2)
      document.documentElement.classList.remove('intro-open', 'intro-covered')
    }
  }, [])

  useEffect(() => {
    if (!eyes || guide || reduced.current || phase === 'leave') return
    const w = window.innerWidth
    const timers: ReturnType<typeof setTimeout>[] = []
    timers.push(setTimeout(() => {
      botOn.current = true
      setBot({ x: w + 30, phase: 'in', ms: 0 }) // за правым краем
      timers.push(setTimeout(() => setBot({ x: Math.round(w * 0.6), phase: 'in', ms: 2600 }), 60))
      timers.push(setTimeout(() => setBot((b) => (b ? { ...b, phase: 'here' } : b)), 2700))
      timers.push(setTimeout(() => setBot({ x: -140, phase: 'out', ms: 3600 }), 10000))
      timers.push(setTimeout(() => {
        botOn.current = false
        setBot(null)
      }, 13700))
    }, 1300))
    return () => {
      timers.forEach(clearTimeout)
      botOn.current = false
    }
  }, [eyes, guide, phase])

  // пока робот на экране, глаза смотрят на него
  useEffect(() => {
    if (!bot) return
    const id = setInterval(() => {
      const r = botEl.current?.getBoundingClientRect()
      const s = stage.current?.getBoundingClientRect()
      if (!r || !s) return
      const ax = r.left + r.width / 2 - (s.left + s.width / 2)
      const ay = r.top + r.height * 0.3 - (s.top + s.height / 2)
      const d = Math.hypot(ax, ay) || 1
      lastMove.current = Date.now() // «бездельные» взгляды по сторонам на паузе
      setLook({ x: ax / d, y: ay / d })
    }, 120)
    return () => clearInterval(id)
  }, [bot])

  const close = useCallback(() => {
    if (phase === 'leave') return
    // по очереди, чтобы ничего не накладывалось: глаза и буквы уходят → появляется логотип → он улетает в меню
    setPhase('leave')
    setEyes(false)
    botOn.current = false
    setBot(null)
    document.documentElement.classList.remove('intro-covered') // портал снова виден до того, как круг начнёт сжиматься
    const q = reduced.current
    setTimeout(() => setLogoOn(true), q ? 0 : 520)
    setTimeout(() => setFlying(false), q ? 0 : 860)
    setTimeout(onClose, q ? 150 : 1750)
  }, [phase, onClose])

  // Esc — назад
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [close])

  // глаза: следят за курсором, а без движения сами смотрят то влево, то вправо
  useEffect(() => {
    let raf = 0
    let last: PointerEvent | null = null
    const apply = () => {
      raf = 0
      const e = last
      const el = stage.current
      if (!e || !el) return
      const r = el.getBoundingClientRect()
      const ex = r.left + r.width / 2
      const ey = r.top + r.height / 2
      const ax = e.clientX - ex
      const ay = e.clientY - ey
      const d = Math.hypot(ax, ay) || 1
      const k = Math.min(1, d / 260)
      lastMove.current = Date.now()
      setLook({ x: (ax / d) * k, y: (ay / d) * k })
    }
    const move = (e: PointerEvent) => {
      if (botOn.current) return
      last = e
      if (!raf) raf = requestAnimationFrame(apply)
    }
    window.addEventListener('pointermove', move, { passive: true })
    const seq = [{ x: -1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0.15 }]
    let i = 0
    const idle = setInterval(() => {
      if (Date.now() - lastMove.current < 2500) return
      setLook(seq[i++ % seq.length])
    }, 900)
    let bt: ReturnType<typeof setTimeout>
    const blinkLoop = () => {
      bt = setTimeout(() => {
        setBlink(true)
        setTimeout(() => setBlink(false), 170)
        blinkLoop()
      }, 2600 + Math.random() * 2800)
    }
    blinkLoop()
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
      clearInterval(idle)
      clearTimeout(bt)
    }
  }, [])

  const leaving = phase === 'leave'
  const open = phase !== 'leave'
  const r = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) + 20

  return createPortal(
    <div className="intro-layer fixed inset-0 z-[100]" role="dialog" aria-label="Narxoz" style={{ colorScheme: 'light', color: INK }}>
      {/* белый круг расходится от логотипа */}
      <div
        className="absolute inset-0"
        style={{
          background: '#FAF9F7',
          backgroundImage: 'radial-gradient(rgba(28,27,26,0.09) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          clipPath: `circle(${flying ? r : 0}px at ${cx}px ${cy}px)`,
          willChange: 'clip-path',
          transition: `clip-path ${leaving ? '0.8s cubic-bezier(.55,0,.75,.35) .1s' : '0.8s cubic-bezier(.2,.7,.2,1)'}`,
        }}
      />

      {/* сам логотип летит в центр и обратно */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: from.left,
          top: from.top,
          width: from.width,
          height: from.height,
          transform: flying ? `translate3d(${dx}px, ${dy}px, 0) scale(${scale})` : 'none',
          willChange: 'transform, opacity',
          opacity: logoOn ? 1 : 0,
          transition: `transform 0.85s cubic-bezier(.45,0,.2,1), opacity ${logoOn ? '0.3s ease' : '0.3s ease .05s'}`,
        }}
      >
        <Image src="/narxoz-logo.png" alt="" width={870} height={265} className="h-full w-auto" priority />
      </div>

      {/* кнопка назад */}
      <button
        onClick={close}
        className="absolute left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium shadow-sm transition-all hover:-translate-x-0.5 sm:left-6 sm:top-6"
        style={{ background: '#fff', borderColor: '#E7E4DE', color: INK, colorScheme: 'light', opacity: open && phase === 'shown' ? 1 : 0, transform: open && phase === 'shown' ? 'none' : 'translateY(-8px)', transition: 'opacity .4s ease, transform .4s ease' }}
      >
        <ArrowLeft size={16} /> {t('intro.back')}
      </button>

      {/* буквы и глаза */}
      <div className={guide ? 'intro-scroll absolute inset-0 z-10 flex flex-col items-center overflow-y-auto px-4 pb-16 pt-24' : 'pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center px-4'}>
        {/* буквы — вырезаны прямо из фирменного логотипа, поэтому форма точь-в-точь как у бренда */}
        <div ref={stage} className="flex select-none items-start" style={{ height: 172 * k, fontSize: 150 * k, transform: eyes ? 'none' : `translate3d(${EYE2 * k / 2}px,0,0)`, transition: 'transform .8s cubic-bezier(.3,1.15,.4,1)', willChange: 'transform' }}>
          {SLICES.map((sl, i) => {
            const delay = 0.55 + i * 0.09
            const style: React.CSSProperties = {
              opacity: phase === 'enter' ? 0 : undefined,
              animation: phase === 'enter' ? 'none' : leaving ? `intro-out .35s ease ${(SLICES.length - i) * 0.03}s both` : `intro-drop .75s cubic-bezier(.3,1.5,.5,1) ${delay}s both`,
              flexShrink: 0,
              willChange: 'transform, opacity',
            }
            // внешняя обёртка отвечает за место и сдвиг (Z), внутренняя — за падение буквы: так transform не конфликтуют
            const wrap: React.CSSProperties = {
              display: 'inline-flex',
              flexShrink: 0,
              marginLeft: sl.ml * k,
              ...(sl.ch === 'Z' ? { transform: eyes ? 'none' : `translate3d(${-EYE2 * k}px,0,0)`, transition: 'transform .8s cubic-bezier(.3,1.15,.4,1)', willChange: 'transform' } : null),
            }
            if (sl.ch === 'O')
              return (
                <span key={sl.ch} style={wrap}>
                  <span className="inline-flex" style={style}>
                    <span className="relative z-[2] inline-flex"><Eye k={k} look={look} blink={blink} open={eyes} /></span>
                    <span
                      className="relative z-[1] inline-flex"
                      style={{
                        marginLeft: 14 * k,
                        opacity: eyes ? 1 : 0,
                        transform: eyes ? 'none' : `translate3d(${-EYE2 * k}px,0,0) rotate(-200deg)`,
                        transition: eyes ? 'transform .8s cubic-bezier(.3,1.15,.4,1), opacity .15s linear' : 'transform .5s ease, opacity .3s ease .15s',
                        willChange: 'transform, opacity',
                      }}
                    >
                      <Eye k={k} look={look} blink={blink} open={eyes} />
                    </span>
                  </span>
                </span>
              )
            return (
              <span key={sl.ch} style={wrap}>
              <span
                style={{
                  ...style,
                  width: (sl.x1 - sl.x0) * k,
                  height: (sl.y1 - LOGO_Y0) * k,
                  backgroundImage: 'url(/narxoz-logo.png)',
                  backgroundSize: `${870 * k}px ${265 * k}px`,
                  backgroundPosition: `${-sl.x0 * k}px ${-LOGO_Y0 * k}px`,
                  backgroundRepeat: 'no-repeat',
                  clipPath: sl.clip,
                }}
              />
              </span>
            )
          })}
        </div>

        <div
          className="text-center" 
          style={{ marginTop: 78 * k, color: INK, opacity: eyes && open ? 1 : 0, transform: eyes && open ? 'none' : 'translateY(10px)', transition: 'opacity .6s ease .3s, transform .6s ease .3s' }}
        >
          <p className="text-sm font-semibold uppercase tracking-[0.35em]" style={{ color: RED }}>Portal</p>
          <p className="mt-2 text-sm" style={{ color: '#6B6863' }}>{t('intro.caption')}</p>
          {online > 0 && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs" style={{ background: '#fff', borderColor: '#E7E4DE', color: '#4B4A47' }}>
              <span className="h-2 w-2 rounded-full" style={{ background: '#22c55e', boxShadow: '0 0 0 3px rgba(34,197,94,.2)' }} />
              {t('intro.online', { n: online })}
            </p>
          )}
        </div>

        {guide && <IntroGuide show={eyes && open} />}
      </div>

      {bot && (
        <div
          ref={botEl}
          className="robo intro-robo"
          data-state={bot.phase === 'here' ? 'wave' : 'walk'}
          data-dir="l"
          style={{ ['--look' as string]: bot.phase === 'here' ? '0.7' : '0', transform: `translate3d(${bot.x}px,0,0)`, transition: bot.ms ? `transform ${bot.ms}ms linear` : 'none' }}
        >
          <span className="robo-3d">
            <RobotSvg />
          </span>
          {bot.phase === 'here' && <span className="intro-robo-say">{t('robo.nopeek')}</span>}
        </div>
      )}
    </div>,
    document.body,
  )
}

// Глаз: кольцо того же размера и толщины, что буква O в логотипе, внутри зрачок с бликом.
function Eye({ k, look, blink, open }: { k: number; look: { x: number; y: number }; blink: boolean; open: boolean }) {
  const max = 26 * k // насколько зрачок может сместиться
  const pupil = 44 * k
  return (
    <span
      className="relative inline-block shrink-0"
      style={{
        width: 146 * k,
        height: 141 * k,
        marginTop: (37 - LOGO_Y0) * k,
        borderRadius: '50%',
        border: `${29 * k}px solid ${RED}`,
        background: '#fff',
        overflow: 'hidden',
        isolation: 'isolate',
      }}
    >
      <span
        className="absolute rounded-full"
        style={{
          width: pupil,
          height: pupil,
          left: '50%',
          top: '50%',
          background: INK,
          transform: `translate3d(calc(-50% + ${look.x * max}px), calc(-50% + ${look.y * max}px), 0) scale(${open ? 1 : 0})`,
          transition: 'transform .45s cubic-bezier(.25,1.25,.5,1)',
          willChange: 'transform',
        }}
      >
        <span className="absolute rounded-full" style={{ background: '#fff', width: pupil * 0.3, height: pupil * 0.3, left: '18%', top: '16%' }} />
      </span>
      {/* веко: опускается сверху и закрывает глаз цветом кольца */}
      <span
        className="absolute"
        style={{
          inset: -2,
          background: RED,
          transformOrigin: '50% 0',
          transform: blink ? 'scaleY(1)' : 'scaleY(0)',
          transition: blink ? 'transform .09s ease-in' : 'transform .18s ease-out',
          willChange: 'transform',
        }}
      />
    </span>
  )
}

// Инструкция для экрана входа: как получить доступ, зарегистрироваться и войти, что умеет каждая роль
// + ссылка на сайт колледжа. «Застряли?» — прямо на страницах регистрации и восстановления пароля (AuthHelp).
const STEPS: { icon: string; title: string; text: string }[] = [
  { icon: '🎟️', title: 'intro.g1_t', text: 'intro.g1_d' },
  { icon: '📝', title: 'intro.g2_t', text: 'intro.g2_d' },
  { icon: '🔐', title: 'intro.g3_t', text: 'intro.g3_d' },
  { icon: '🚀', title: 'intro.g4_t', text: 'intro.g4_d' },
]

function IntroGuide({ show }: { show: boolean }) {
  const { t } = useI18n()
  return (
    <div className="mt-8 w-full max-w-3xl" style={{ opacity: show ? 1 : 0, transition: 'opacity .4s ease' }}>
      {show && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {STEPS.map((st, i) => (
              <div
                key={st.title}
                className="intro-step relative overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm"
                style={{ borderColor: '#EDE9E3', animationDelay: `${0.25 + i * 0.16}s` }}
              >
                <span className="intro-num absolute right-3 top-2 font-bold" style={{ color: '#F3D3DA', fontSize: 44, lineHeight: 1 }}>{i + 1}</span>
                <span className="intro-icon inline-flex h-11 w-11 items-center justify-center rounded-xl text-2xl" style={{ background: '#FCEEF1', animationDelay: `${0.5 + i * 0.16}s` }}>
                  {st.icon}
                </span>
                <p className="mt-3 font-semibold" style={{ color: INK }}>{t(st.title as Key)}</p>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: '#6B6863' }}>{t(st.text as Key)}</p>
              </div>
            ))}
          </div>

          <IntroRoles delay={0.95} />

          <a
            href="https://collegenarxoz.edu.kz/"
            target="_blank"
            rel="noopener noreferrer"
            className="intro-link group mt-5 flex items-center gap-4 rounded-2xl p-4 text-left text-white shadow-lg"
            style={{ background: 'linear-gradient(135deg, #CC222D, #8E0C22)', animationDelay: '1.1s' }}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-2xl">🌐</span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs uppercase tracking-widest text-white/70">{t('intro.site_k')}</span>
              <span className="block truncate text-lg font-semibold">collegenarxoz.edu.kz</span>
              <span className="block text-xs text-white/80">{t('intro.site_d')}</span>
            </span>
            <span className="intro-arrow text-2xl transition-transform group-hover:translate-x-1">→</span>
          </a>

          {/* подвал: контакты колледжа, как на официальном сайте */}
          <footer className="intro-step mt-8 border-t pt-6 text-left text-sm" style={{ borderColor: '#E7E4DE', color: '#4B4A47', animationDelay: '1.25s' }}>
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: RED }}>{t('college.contacts')}</p>
            <div className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-3">
              <div className="space-y-2.5">
                {COLLEGE.phones.map((p) => (
                  <a key={p.tel} href={`tel:${p.tel}`} className="intro-contact flex items-center gap-2.5">
                    <Phone size={16} style={{ color: RED }} className="shrink-0" /> {p.label}
                  </a>
                ))}
              </div>
              <a href={`mailto:${COLLEGE.email}`} className="intro-contact flex items-center gap-2.5 self-start">
                <Mail size={16} style={{ color: RED }} className="shrink-0" /> {COLLEGE.email}
              </a>
              <a href={COLLEGE.map} target="_blank" rel="noopener noreferrer" className="intro-contact flex items-start gap-2.5">
                <MapPin size={16} style={{ color: RED }} className="mt-0.5 shrink-0" /> {t('college.address')}
              </a>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: '#8A8680' }}>
              <span>© {new Date().getFullYear()} {t('college.name')}</span>
              <CollegeSocials className="intro-social bg-white" style={{ borderColor: '#E7E4DE', color: '#4B4A47' }} />
            </div>
          </footer>
        </>
      )}
    </div>
  )
}

