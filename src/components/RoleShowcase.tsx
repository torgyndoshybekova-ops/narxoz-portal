'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'

// Витрина на экране входа: для каждой роли — живая мини-сцена портала (расписание, журнал, уведомление,
// аналитика, ИИ-учитель, ключи). Ноутбук: большая карточка с 3D-наклоном за курсором и плавающими X.
// Телефон: компактная карточка, листается свайпом.
type SlideRole = 'student' | 'teacher' | 'parent' | 'director' | 'ai' | 'guard' | 'canteen' | 'events' | 'library'
const ROLES: SlideRole[] = ['student', 'teacher', 'ai', 'canteen', 'parent', 'events', 'director', 'library', 'guard']
const DURATION = 4600

function useSlides() {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [tick, setTick] = useState(0) // перезапуск полоски прогресса
  useEffect(() => {
    if (paused) return
    const tm = setTimeout(() => {
      setIndex((i) => (i + 1) % ROLES.length)
      setTick((n) => n + 1)
    }, DURATION)
    return () => clearTimeout(tm)
  }, [index, paused, tick])
  const go = useCallback((i: number) => {
    setIndex(((i % ROLES.length) + ROLES.length) % ROLES.length)
    setTick((n) => n + 1)
  }, [])
  return { index, go, paused, setPaused, tick }
}

/* ---------------- мини-сцены ---------------- */

function SceneStudent({ t }: { t: (k: Key) => string }) {
  const rows = [
    { time: '08:30', name: t('sc.s_db'), room: '204' },
    { time: '10:10', name: t('sc.s_math'), room: '118' },
    { time: '11:50', name: 'English', room: '301' },
  ]
  return (
    <div className="space-y-2">
      <p className="sc-in text-[11px] font-semibold uppercase tracking-wider text-gray-400">{t('sc.today')}</p>
      {rows.map((r, i) => (
        <div key={i} className="sc-in flex items-center gap-3 rounded-xl px-3 py-2" style={{ background: '#F6F4F1', animationDelay: `${0.15 + i * 0.12}s` }}>
          <span className="text-xs font-semibold text-gray-500">{r.time}</span>
          <span className="flex-1 truncate text-sm font-medium text-[#1C1B1A]">{r.name}</span>
          <span className="text-[11px] text-gray-400">{r.room}</span>
        </div>
      ))}
      <div className="sc-in flex items-center justify-between pt-1" style={{ animationDelay: '.6s' }}>
        <span className="text-xs text-gray-500">{t('sc.last_grade')}</span>
        <span className="sc-pop rounded-lg px-2.5 py-1 text-sm font-bold text-white" style={{ background: '#16a34a', animationDelay: '.9s' }}>95</span>
      </div>
    </div>
  )
}

function SceneTeacher({ t }: { t: (k: Key) => string }) {
  const names = ['Аружан С.', 'Диас Қ.', 'Мадина Т.']
  const marks = [['✓', '✓', '92', '✓'], ['✓', 'Н', '78', '✓'], ['✓', '✓', '88', '✓']]
  return (
    <div>
      <p className="sc-in mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{t('sc.journal')} · A-1</p>
      <div className="space-y-1.5">
        {names.map((n, r) => (
          <div key={n} className="sc-in flex items-center gap-2" style={{ animationDelay: `${0.1 + r * 0.1}s` }}>
            <span className="w-20 truncate text-xs font-medium text-[#1C1B1A]">{n}</span>
            {marks[r].map((m, c) => (
              <span
                key={c}
                className="sc-pop flex h-7 flex-1 items-center justify-center rounded-md text-xs font-bold"
                style={{
                  animationDelay: `${0.45 + (r * 4 + c) * 0.07}s`,
                  background: m === 'Н' ? '#FEE2E2' : /\d/.test(m) ? '#DCFCE7' : '#F6F4F1',
                  color: m === 'Н' ? '#DC2626' : /\d/.test(m) ? '#15803D' : '#6B6863',
                }}
              >
                {m}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function SceneParent({ t }: { t: (k: Key) => string }) {
  return (
    <div className="relative">
      <div className="sc-drop flex items-start gap-3 rounded-2xl p-3 shadow-lg" style={{ background: '#fff', border: '1px solid #EEE' }}>
        <span className="sc-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ background: '#C41230' }}>🔔</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#1C1B1A]">{t('sc.new_grade')}</p>
          <p className="text-xs text-gray-500">{t('sc.s_math')} · <b style={{ color: '#16a34a' }}>95</b></p>
        </div>
      </div>
      <div className="sc-drop mt-2 flex items-start gap-3 rounded-2xl p-3 opacity-90" style={{ background: '#fff', border: '1px solid #EEE', animationDelay: '.7s' }}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: '#FEF3C7' }}>📅</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#1C1B1A]">{t('sc.attended')}</p>
          <p className="text-xs text-gray-500">5/5 · {t('sc.this_week')}</p>
        </div>
      </div>
    </div>
  )
}

function SceneDirector({ t }: { t: (k: Key) => string }) {
  const bars = [62, 78, 54, 88, 71]
  return (
    <div>
      <div className="sc-in mb-3 flex items-end justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">{t('sc.attendance')}</p>
          <p className="text-2xl font-bold text-[#1C1B1A]"><Count to={93} />%</p>
        </div>
        <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: '#DCFCE7', color: '#15803D' }}>▲ 4%</span>
      </div>
      <div className="flex h-20 items-end gap-2">
        {bars.map((h, i) => (
          <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="sc-bar w-full rounded-t-md" style={{ height: `${h}%`, background: i === 3 ? '#C41230' : '#F3C6CF', animationDelay: `${0.2 + i * 0.1}s` }} />
            <span className="text-[10px] text-gray-400">{['A-1', 'A-2', 'B-1', 'B-2', 'C-1'][i]}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function SceneAi({ t }: { t: (k: Key) => string }) {
  return (
    <div className="space-y-2">
      <div className="sc-in ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md px-3 py-2 text-xs text-white" style={{ background: '#C41230' }}>
        {t('sc.ai_q')}
      </div>
      <div className="sc-in flex items-end gap-2" style={{ animationDelay: '.5s' }}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs text-white" style={{ background: 'linear-gradient(135deg,#C41230,#8E0C22)' }}>AI</span>
        <div className="relative rounded-2xl rounded-bl-md px-3 py-2 text-xs text-[#1C1B1A]" style={{ background: '#F6F4F1' }}>
          <span className="sc-dots inline-flex gap-1"><i /><i /><i /></span>
          <span className="sc-answer">{t('sc.ai_a')}</span>
        </div>
      </div>
      <div className="sc-in flex gap-1.5 pt-1" style={{ animationDelay: '2.2s' }}>
        {['A', 'B', 'C', 'D'].map((x, i) => (
          <span key={x} className="flex h-7 flex-1 items-center justify-center rounded-lg border text-xs font-semibold" style={i === 1 ? { background: '#DCFCE7', borderColor: '#16a34a', color: '#15803D' } : { borderColor: '#E7E4DE', color: '#6B6863' }}>
            {x}
          </span>
        ))}
      </div>
    </div>
  )
}

function SceneGuard({ t }: { t: (k: Key) => string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="sc-key flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-4xl" style={{ background: '#E0EAF7' }}>🔑</div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="sc-in rounded-xl px-3 py-2" style={{ background: '#F6F4F1', animationDelay: '.2s' }}>
          <p className="text-xs text-gray-500">{t('sc.room')} 204</p>
          <p className="text-sm font-semibold text-[#1C1B1A]">{t('sc.key_out')}</p>
        </div>
        <div className="sc-pop inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: '#DCFCE7', color: '#15803D', animationDelay: '.8s' }}>
          ✓ 08:12 · Kamil
        </div>
      </div>
    </div>
  )
}

function SceneCanteen({ t }: { t: (k: Key) => string }) {
  const rows = [
    { e: '☕', n: t('sc.c_cappu'), p: '700 ₸' },
    { e: '🥟', n: t('sc.c_samsa'), p: '350 ₸', flip: true },
    { e: '🍛', n: t('sc.c_plov'), p: '1 200 ₸' },
  ]
  return (
    <div className="space-y-1.5">
      <div className="sc-in flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">{t('sc.c_menu')}</p>
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: '#DCFCE7', color: '#15803D' }}><i className="sc-live h-1.5 w-1.5 rounded-full" style={{ background: '#16a34a' }} />{t('sc.c_open')}</span>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="sc-in flex items-center gap-2.5 rounded-xl px-2.5 py-1.5" style={{ background: '#F6F4F1', animationDelay: `${0.12 + i * 0.1}s` }}>
          <span className={`text-xl ${i === 0 ? 'sc-steamy' : ''}`}>{r.e}</span>
          <span className="flex-1 truncate text-sm font-medium text-[#1C1B1A]">{r.n}</span>
          <span className="text-sm font-bold" style={{ color: '#C41230' }}>{r.p}</span>
          <span className="relative inline-grid text-[10px] font-semibold">
            <span className={`col-start-1 row-start-1 rounded-full px-1.5 py-0.5 ${r.flip ? 'sc-out' : ''}`} style={{ background: '#DCFCE7', color: '#15803D' }}>{t('sc.c_have')}</span>
            {r.flip && <span className="sc-flipin col-start-1 row-start-1 rounded-full px-1.5 py-0.5" style={{ background: '#FFEDD5', color: '#C2410C' }}>{t('sc.c_low')}</span>}
          </span>
        </div>
      ))}
      <div className="sc-ticket flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-white" style={{ background: '#16a34a' }}>
        <span className="text-lg font-black tracking-wider">042</span><span className="flex-1">{t('sc.c_ready')}</span><span>🎉</span>
      </div>
    </div>
  )
}

const QR = '1111111010010111000001110100101110101110100011101011101011010001001100000111011001111111010101'
function SceneEvents({ t }: { t: (k: Key) => string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0 overflow-hidden rounded-xl p-1.5" style={{ background: '#fff', border: '1px solid #EEE' }}>
        <div className="grid grid-cols-8 gap-[2px]">
          {Array.from(QR.slice(0, 64)).map((b, i) => (
            <span key={i} className="sc-qr h-2.5 w-2.5 rounded-[2px]" style={{ background: b === '1' ? '#1C1B1A' : 'transparent', animationDelay: `${((i * 37) % 64) * 0.012}s` }} />
          ))}
        </div>
        <span className="sc-scan pointer-events-none absolute inset-x-0 h-6" style={{ background: 'linear-gradient(to bottom, transparent, rgba(196,18,48,.35), transparent)' }} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="sc-in truncate text-sm font-semibold text-[#1C1B1A]">🎉 {t('sc.e_title')}</p>
        <p className="sc-in text-xs text-gray-500" style={{ animationDelay: '.2s' }}>{t('sc.e_checked')} <b className="text-[#1C1B1A]"><Count to={128} /></b></p>
        <div className="relative h-7">
          <span className="sc-pop inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: '#DCFCE7', color: '#15803D', animationDelay: '1.1s' }}>✓ {t('sc.e_you')}</span>
          <span className="sc-points absolute left-24 top-0 text-sm font-black" style={{ color: '#d97706' }}>+5 ★</span>
        </div>
      </div>
    </div>
  )
}

function SceneLibrary({ t }: { t: (k: Key) => string }) {
  const bars = [3, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 3, 1, 2, 1, 3, 1, 2]
  return (
    <div className="flex items-center gap-4">
      <div className="sc-book relative flex h-24 w-16 shrink-0 flex-col justify-end rounded-r-lg rounded-l-sm p-1.5" style={{ background: 'linear-gradient(135deg,#C41230,#8E0C22)', boxShadow: 'inset 4px 0 0 rgba(0,0,0,.18)' }}>
        <div className="relative flex h-7 items-end gap-[1.5px] rounded-sm bg-white px-1 pb-0.5">
          {bars.map((w, i) => <span key={i} className="h-5" style={{ width: w, background: '#1C1B1A' }} />)}
          <span className="sc-laser absolute inset-y-0 w-[2px]" style={{ background: '#ef4444', boxShadow: '0 0 6px #ef4444' }} />
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="sc-in text-[11px] font-semibold uppercase tracking-wider text-gray-400" style={{ animationDelay: '.1s' }}>ISBN</p>
        <p className="sc-type overflow-hidden whitespace-nowrap font-mono text-sm font-semibold text-[#1C1B1A]">978-601-7-12345-6</p>
        <p className="sc-in truncate text-sm text-gray-500" style={{ animationDelay: '1.2s' }}>{t('sc.l_book')}</p>
        <span className="sc-pop inline-flex rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: '#DCFCE7', color: '#15803D', animationDelay: '1.6s' }}>✓ {t('sc.l_issued')}</span>
      </div>
    </div>
  )
}

function Count({ to }: { to: number }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    // анимация выключена — сразу итоговое число
    const instant = document.documentElement.dataset.anim === 'off'
    const t0 = performance.now() - (instant ? 10_000 : 0)
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 1100)
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return <>{v}</>
}

const SCENES: Record<SlideRole, (p: { t: (k: Key) => string }) => React.ReactElement> = {
  student: SceneStudent,
  teacher: SceneTeacher,
  parent: SceneParent,
  director: SceneDirector,
  ai: SceneAi,
  guard: SceneGuard,
  canteen: SceneCanteen,
  events: SceneEvents,
  library: SceneLibrary,
}
const EMOJI: Record<SlideRole, string> = { student: '🎓', teacher: '📘', parent: '👨‍👩‍👧', director: '📊', ai: '🤖', guard: '🛡️', canteen: '☕', events: '🎟️', library: '📚' }

/* ---------------- витрина ---------------- */

export default function RoleShowcase({ variant = 'panel' }: { variant?: 'panel' | 'compact' }) {
  const { t } = useI18n()
  const tk = (k: Key) => t(k)
  const { index, go, paused, setPaused, tick } = useSlides()
  const role = ROLES[index]
  const Scene = SCENES[role]
  const title = t(`showcase.${role}.title` as Key)
  const sub = t(`showcase.${role}.sub` as Key)
  const card = useRef<HTMLDivElement>(null)
  const touch = useRef<number | null>(null)

  // 3D-наклон карточки за курсором (только ноутбук)
  function tilt(e: React.PointerEvent) {
    const el = card.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    el.style.transform = `perspective(900px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateZ(0)`
  }
  function untilt() {
    if (card.current) card.current.style.transform = ''
  }

  const progress = (i: number, light: boolean) => (
    <button
      key={ROLES[i]}
      aria-label={t(`showcase.${ROLES[i]}.title` as Key)}
      onClick={() => go(i)}
      className="relative h-1.5 overflow-hidden rounded-full transition-all"
      style={{ width: i === index ? 28 : 8, background: light ? 'rgba(255,255,255,.3)' : 'var(--color-border)' }}
    >
      {i === index && (
        <span
          key={tick}
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: light ? '#fff' : 'var(--color-primary)', animation: `sc-progress ${DURATION}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
        />
      )}
    </button>
  )

  if (variant === 'compact') {
    return (
      <div
        className="sc-compact relative mb-6 overflow-hidden rounded-2xl p-4 lg:hidden"
        style={{ background: 'linear-gradient(135deg, #C41230, #8E0C22)' }}
        onTouchStart={(e) => {
          touch.current = e.touches[0].clientX
          setPaused(true)
        }}
        onTouchEnd={(e) => {
          const s = touch.current
          touch.current = null
          setPaused(false)
          if (s === null) return
          const dx = e.changedTouches[0].clientX - s
          if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1))
        }}
      >
        <FloatingX small />
        <div key={role} className="relative">
          <div className="sc-in mb-3 flex items-center gap-2 text-white">
            <span className="text-lg">{EMOJI[role]}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{title}</p>
              <p className="truncate text-[11px] text-white/75">{sub}</p>
            </div>
          </div>
          {/* одинаковая высота у всех сцен — форма входа под карточкой не прыгает */}
          <div className="sc-card flex min-h-[232px] flex-col justify-center rounded-xl p-3 shadow-lg" style={{ colorScheme: 'light', background: '#fff' }}>
            <Scene t={tk} />
          </div>
        </div>
        <div className="relative mt-3 flex justify-center gap-1.5">{ROLES.map((_, i) => progress(i, true))}</div>
      </div>
    )
  }

  return (
    <div className="relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => { setPaused(false); untilt() }} onPointerMove={tilt}>
      <FloatingX />
      <div key={role} className="relative max-w-md">
        <div className="sc-in mb-5 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-2xl backdrop-blur">{EMOJI[role]}</span>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/90">{index + 1} / {ROLES.length}</span>
        </div>
        <h1 className="sc-title font-display text-4xl font-bold leading-tight text-white">
          {title.split(' ').map((w, i) => (
            <span key={i} className="sc-word" style={{ animationDelay: `${i * 0.08}s` }}>{w}&nbsp;</span>
          ))}
        </h1>
        <p className="sc-in mt-3 text-white/80" style={{ animationDelay: '.25s' }}>{sub}</p>
        <div ref={card} className="sc-card mt-8 flex min-h-[260px] flex-col justify-center rounded-2xl p-5 shadow-2xl" style={{ transition: 'transform .2s ease-out', colorScheme: 'light', background: '#fff' }}>
          <Scene t={tk} />
        </div>
      </div>
      <div className="relative flex gap-2 pt-8">{ROLES.map((_, i) => progress(i, true))}</div>
    </div>
  )
}

// Плавающие фирменные X на фоне (CSS-анимация, без JS)
function FloatingX({ small = false }: { small?: boolean }) {
  const items = small
    ? [{ l: '78%', t: '-10%', s: 70, d: 0 }, { l: '-8%', t: '60%', s: 50, d: 2 }]
    : [{ l: '70%', t: '-30%', s: 160, d: 0 }, { l: '-20%', t: '55%', s: 120, d: 3 }, { l: '85%', t: '70%', s: 90, d: 1.5 }, { l: '35%', t: '-55%', s: 70, d: 4 }]
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {items.map((x, i) => (
        <span key={i} className="sc-x absolute font-display font-bold text-white" style={{ left: x.l, top: x.t, fontSize: x.s, animationDelay: `${x.d}s` }}>
          X
        </span>
      ))}
    </div>
  )
}
