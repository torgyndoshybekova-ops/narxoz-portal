'use client'

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/lib/i18n/client'
import { P_N, P_A, P_R, P_X, P_O, P_Z } from '@/lib/brandLogo'
import { SPLASH_SFX, sfx, soundOn, unlockSound } from '@/lib/splashSound'

// Заставка NC: N прыгает как желе и толкает C, C отвечает, снизу «NARXOZ COLLEGE» и приветствие,
// затем N растягивается на весь экран — переход на сайт. Вся анимация на CSS (globals.css, «Заставка NC»).
// Когда и какую показать при загрузке, решает inline-скрипт в layout (до первой отрисовки):
//   первый заход — полная; первый за день — короткая с приветствием; праздник — полная с конфетти/снегом.
// Повторы: playSplash() — после входа (короткая), кнопка в профиле и тройной клик по логотипу (полная).

export type SplashVariant = 'push' | 'dodge' | 'slam'
const VARIANTS: SplashVariant[] = ['push', 'dodge', 'slam']
export const randomVariant = () => VARIANTS[Math.floor(Math.random() * VARIANTS.length)]
const GREETS = ['welcome', 'morning', 'day', 'evening', 'night', 'newyear', 'nauryz', 'sept1', 'indep'] as const
// длительность при --k = 1; полная идёт с --k 1.35 (~6,4 с), короткая — 0.75 (~3,5 с), как в CSS
const BASE = 4750
const K_FULL = 1.35
const K_SHORT = 0.75
const FAST = 4 // во сколько раз ускоряется по нажатию
// буквы логотипа по порядку: N A R X O Z
// промежуток между буквами NARXOZ (в единицах viewBox; ширина слова ~856)
const LETTER_GAP = 16
const LETTERS: { d: string; even?: boolean }[] = [{ d: P_N }, { d: P_A, even: true }, { d: P_R, even: true }, { d: P_X }, { d: P_O, even: true }, { d: P_Z }]

// время суток и дата по Алматы (UTC+5)
export function greetNow() {
  const h = (new Date().getUTCHours() + 5) % 24
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'day' : 'evening'
}
const almatyDay = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)

// показали сегодня — «первый заход за день» уже не повторяем
export function markSplashSeen() {
  try {
    localStorage.setItem('nx-splash-seen', '1')
    localStorage.setItem('nx-splash-day', almatyDay())
  } catch {}
}

export function playSplash(o: { kind?: 'full' | 'short'; variant?: SplashVariant; greet?: string } = {}) {
  window.dispatchEvent(new CustomEvent('nx-splash', { detail: o }))
}

// частицы праздника: позиции детерминированы, чтобы сервер и браузер рисовали одинаково
const FX = Array.from({ length: 28 }, (_, i) => ({
  ['--x' as string]: `${(i * 37 + 11) % 100}%`,
  ['--d' as string]: String(2.2 + (i % 5) * 0.35),
  ['--w' as string]: String((i % 7) * 0.28),
  ['--dx' as string]: `${(i % 2 ? 1 : -1) * (12 + (i % 4) * 9)}px`,
}))

export default function SplashIntro() {
  const { t } = useI18n()
  const [run, setRun] = useState<{ id: number; skip: boolean } | null>({ id: 0, skip: false })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const started = useRef(0)
  const total = useRef(0)
  const root = useRef<HTMLDivElement | null>(null)
  const sfxTimers = useRef<ReturnType<typeof setTimeout>[]>([])

  // звуки по ключевым кадрам; elapsed — сколько уже прошло, speed/pitch — для ускорения по нажатию
  const scheduleSfx = (elapsed: number, speed = 1, pitch = 1) => {
    sfxTimers.current.splice(0).forEach(clearTimeout) // массив тот же — его чистит и размонтирование
    const html = document.documentElement
    if (!soundOn() || html.dataset.splash !== 'play') return
    const kk = html.dataset.splashKind === 'short' ? K_SHORT : K_FULL
    for (const [sec, name] of SPLASH_SFX[html.dataset.splashVar || 'push'] || SPLASH_SFX.push) {
      const ms = sec * kk * 1000
      if (ms < elapsed) continue
      sfxTimers.current.push(setTimeout(() => sfx(name, pitch), (ms - elapsed) / speed))
    }
  }

  useEffect(() => {
    const html = document.documentElement
    const k = () => (html.dataset.splashKind === 'short' ? K_SHORT : K_FULL)
    // звук разрешается только после нажатия: будим его на любом касании/клавише
    const unlock = () => unlockSound()
    // iOS Safari разрешает звук только на touchend/click, Chrome — уже на pointerdown
    const UNLOCK = ['pointerdown', 'touchend', 'click', 'keydown'] as const
    UNLOCK.forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }))
    const finish = (ms: number) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        setRun(null)
        html.dataset.splash = 'done'
      }, ms)
    }
    started.current = performance.now()
    total.current = html.dataset.splash === 'play' ? BASE * k() : 0
    finish(total.current)
    scheduleSfx(0) // при загрузке страницы до нажатия звук молчит — браузер не разрешит

    const onPlay = (e: Event) => {
      if (html.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const d = ((e as CustomEvent).detail || {}) as { kind?: string; variant?: string; greet?: string }
      html.dataset.splash = 'play'
      html.dataset.splashKind = d.kind === 'short' ? 'short' : 'full'
      html.dataset.splashVar = d.variant || randomVariant()
      html.dataset.splashGreet = d.greet || ''
      delete html.dataset.splashOcc
      setRun((r) => ({ id: (r?.id ?? 0) + 1, skip: false })) // новый id — анимации начинаются заново
      started.current = performance.now()
      total.current = BASE * k()
      finish(total.current)
      unlockSound()
      scheduleSfx(0)
    }
    window.addEventListener('nx-splash', onPlay)
    const timers = sfxTimers.current
    return () => {
      window.removeEventListener('nx-splash', onPlay)
      UNLOCK.forEach((ev) => window.removeEventListener(ev, unlock, { capture: true }))
      if (timer.current) clearTimeout(timer.current)
      timers.forEach(clearTimeout)
    }
  }, [])

  if (!run) return null

  return (
    <div
      key={run.id}
      className="nx-splash"
      aria-hidden="true"
      ref={root}
      onClick={() => {
        // нажатие — не обрезаем, а ускоряем: заставка красиво доигрывает до финала
        if (run.skip || !root.current) return
        root.current.getAnimations({ subtree: true }).forEach((a) => (a.playbackRate = FAST))
        setRun((r) => (r ? { ...r, skip: true } : r))
        const elapsed = performance.now() - started.current
        const left = Math.max(0, total.current - elapsed)
        // оставшиеся звуки — быстрее и чуть выше, как перемотка
        scheduleSfx(elapsed, FAST, 1.45)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => {
          setRun(null)
          document.documentElement.dataset.splash = 'done'
        }, left / FAST + 60)
      }}
    >
      <div className="nx-sp-fx">
        {FX.map((s, i) => (
          <i key={i} style={s} />
        ))}
      </div>
      <div className="nx-sp-stage">
        <div className="nx-sp-logo">
          {/* внешняя обёртка — финальное растяжение, внутренняя — прыжки «желе» */}
          <div className="nx-sp-n-out">
            <div className="nx-sp-n">
              <svg viewBox="0 0 192 200" preserveAspectRatio="none">
                {/* тёмная «толщина» снизу — объём и контраст на красном */}
                <path className="nx-sp-depth" d="M0 200V0h60l72 118V0h60v200h-60L60 82v118z" transform="translate(0 11)" />
                <path d="M0 200V0h60l72 118V0h60v200h-60L60 82v118z" fill="#fff" />
              </svg>
            </div>
          </div>
          <div className="nx-sp-c-out">
            <div className="nx-sp-c">
              <svg viewBox="0 0 182 200" preserveAspectRatio="none">
                <path className="nx-sp-depth-stroke" d="M155.9 53A73 73 0 1 0 155.9 147" fill="none" strokeWidth="54" transform="translate(0 11)" />
                <path d="M155.9 53A73 73 0 1 0 155.9 147" fill="none" stroke="#fff" strokeWidth="54" />
              </svg>
            </div>
          </div>
        </div>
        <div className="nx-sp-brand">
          {/* буквы чуть разведены (LETTER_GAP), чтобы не слипались; viewBox расширен на эти промежутки */}
          <svg className="nx-sp-wordmark" viewBox={`8 8 ${856 + LETTER_GAP * (LETTERS.length - 1)} 234`} aria-hidden="true">
            {/* тёмная «толщина» — копия букв со сдвигом вниз (вместо CSS-фильтра: фильтр на анимации тормозит телефон) */}
            {LETTERS.map((l, i) => (
              <g key={i} transform={`translate(${i * LETTER_GAP} 0)`}>
                {/* сдвиг — на обёртке: у самой буквы transform занят анимацией появления */}
                <g transform="translate(0 9)">
                  <path className="nx-sp-l" d={l.d} fill="#7A0A1C" fillRule={l.even ? 'evenodd' : undefined} style={{ animationDelay: `calc(var(--k) * ${(2.1 + i * 0.07).toFixed(2)}s)` }} />
                </g>
                <path className="nx-sp-l" d={l.d} fill="#fff" fillRule={l.even ? 'evenodd' : undefined} style={{ animationDelay: `calc(var(--k) * ${(2.1 + i * 0.07).toFixed(2)}s)` }} />
              </g>
            ))}
          </svg>
          <p className="nx-sp-college">COLLEGE</p>
        </div>
        <p className="nx-sp-greet">
          {GREETS.map((g) => (
            <span key={g} data-g={g}>
              {t(`splash.${g}` as 'splash.welcome')}
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}
