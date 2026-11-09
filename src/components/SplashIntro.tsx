'use client'

import { useEffect, useState } from 'react'

// Заставка при первом заходе на сайт (один раз за сессию вкладки / запуск PWA).
// N прыгает как желе и толкает C, C отвечает, снизу выходит «NARXOZ COLLEGE»,
// затем N растягивается на весь экран — переход на сайт.
// Вся анимация на CSS (globals.css, блок «Заставка NC»): стартует с первым кадром, ещё до гидрации.
// Показывать или нет, решает inline-скрипт в layout: html[data-splash='play' | 'skip'].
const TOTAL = 4500 // мс, совпадает с концом nx-bg-out в CSS
const WORD = 'NARXOZ COLLEGE'

export default function SplashIntro() {
  const [state, setState] = useState<'on' | 'skip' | 'gone'>('on')

  useEffect(() => {
    const play = document.documentElement.dataset.splash === 'play'
    const t = setTimeout(() => setState('gone'), play ? TOTAL : 0)
    return () => clearTimeout(t)
  }, [])

  // тап по заставке — пропустить
  useEffect(() => {
    if (state !== 'skip') return
    const t = setTimeout(() => setState('gone'), 320)
    return () => clearTimeout(t)
  }, [state])

  if (state === 'gone') return null

  return (
    <div className={`nx-splash${state === 'skip' ? ' is-skip' : ''}`} aria-hidden="true" onClick={() => setState('skip')}>
      <div className="nx-sp-stage">
        <div className="nx-sp-logo">
          {/* внешняя обёртка — финальное растяжение, внутренняя — прыжки «желе» */}
          <div className="nx-sp-n-out">
            <div className="nx-sp-n">
              <svg viewBox="0 0 192 200">
                <path d="M0 200V0h60l72 118V0h60v200h-60L60 82v118z" fill="#fff" />
              </svg>
            </div>
          </div>
          <div className="nx-sp-c-out">
            <div className="nx-sp-c">
              <svg viewBox="0 0 182 200">
                <path d="M155.9 53A73 73 0 1 0 155.9 147" fill="none" stroke="#fff" strokeWidth="54" />
              </svg>
            </div>
          </div>
        </div>
        <p className="nx-sp-word">
          {[...WORD].map((ch, i) => (
            <span key={i} style={{ animationDelay: `${2.1 + i * 0.045}s` }}>
              {ch === ' ' ? ' ' : ch}
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}
