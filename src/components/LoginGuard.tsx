'use client'

import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/client'

const RED = '#C41230'

// Подсказка после 5 неверных паролей: «Забыли пароль?» собирается по буквам, ниже — сколько попыток осталось.
export function ForgotHint({ fails, max, email }: { fails: number; max: number; email: string }) {
  const { t } = useI18n()
  const text = t('lg.forgot_big')
  const left = Math.max(0, max - fails)
  return (
    <div className="lg-hint rounded-2xl border p-4 text-center" style={{ borderColor: '#F3C3CC', background: 'color-mix(in srgb, #C41230 6%, var(--color-surface))' }}>
      <a href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="lg-word inline-block font-display text-2xl font-bold" style={{ color: RED }} aria-label={text}>
        {Array.from(text).map((ch, i) => (
          <span key={i} className="lg-ch inline-block" style={{ animationDelay: `${i * 0.05}s, ${1 + i * 0.06}s` }} aria-hidden>
            {ch === ' ' ? ' ' : ch}
          </span>
        ))}
      </a>
      <p className="mt-1 text-sm text-gray-500">{t('lg.forgot_sub')}</p>
      <div className="mt-3 flex justify-center gap-1" aria-label={t('lg.left', { n: left })}>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className="h-1.5 w-5 rounded-full" style={{ background: i < fails ? RED : 'var(--color-border)', transition: 'background .4s ease' }} />
        ))}
      </div>
      <p className="mt-1.5 text-xs font-medium" style={{ color: left <= 2 ? RED : 'var(--color-ink)' }}>{t('lg.left', { n: left })}</p>
    </div>
  )
}

// короткий «щелчок» замка (без файлов: синтез звука в браузере)
function click() {
  try {
    const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const AC = W.AudioContext || W.webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const at = ctx.currentTime
    for (const [d, f] of [[0, 1800], [0.07, 900]] as const) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'square'
      o.frequency.setValueAtTime(f, at + d)
      g.gain.setValueAtTime(0.0001, at + d)
      g.gain.exponentialRampToValueAtTime(0.18, at + d + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.05)
      o.connect(g).connect(ctx.destination)
      o.start(at + d)
      o.stop(at + d + 0.06)
    }
    setTimeout(() => ctx.close(), 400)
  } catch {
    /* звук не обязателен */
  }
}

// Экран блокировки после 10 неверных паролей: ключ входит в замок, поворачивается — щёлк — дужка закрывается.
export function LockScreen({ until, email, onClose }: { until: string; email: string; onClose: () => void }) {
  const { t } = useI18n()
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(until) - Date.now()))

  useEffect(() => {
    const s = setTimeout(click, 980) // в момент поворота ключа
    const id = setInterval(() => setLeft(Math.max(0, Date.parse(until) - Date.now())), 1000)
    return () => {
      clearTimeout(s)
      clearInterval(id)
    }
  }, [until])

  const mm = String(Math.floor(left / 60000)).padStart(2, '0')
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0')
  const done = left <= 0

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="alertdialog" aria-label={t('lg.locked_title')}>
      <div className="lg-card w-full max-w-sm rounded-3xl p-6 text-center shadow-2xl" style={{ background: 'var(--color-surface)' }}>
        <svg className={`mx-auto ${done ? 'lg-unlock' : ''}`} width="150" height="150" viewBox="0 0 150 150" aria-hidden>
          {/* дужка */}
          <path className="lg-shackle" d="M50 70 V48 a25 25 0 0 1 50 0 V70" fill="none" stroke="#9CA3AF" strokeWidth="11" strokeLinecap="round" />
          {/* корпус */}
          <g className="lg-body">
            <rect x="32" y="64" width="86" height="66" rx="16" fill={RED} />
            <rect x="32" y="64" width="86" height="12" rx="6" fill="#fff" opacity=".12" />
            <circle cx="75" cy="92" r="8" fill="#5b0716" />
            <rect x="72" y="96" width="6" height="16" rx="3" fill="#5b0716" />
          </g>
          {/* ключ */}
          <g className="lg-key">
            <circle cx="126" cy="98" r="11" fill="none" stroke="#F59E0B" strokeWidth="6" />
            <path d="M115 98 H82 M90 98 v7 M97 98 v5" fill="none" stroke="#F59E0B" strokeWidth="6" strokeLinecap="round" />
          </g>
          {/* искры «щёлк» */}
          <g className="lg-spark" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round">
            <path d="M40 40 l-8 -8" /><path d="M110 40 l8 -8" /><path d="M75 22 v-10" />
          </g>
        </svg>
        <h2 className="mt-2 font-display text-2xl font-bold">{done ? t('lg.unlocked') : t('lg.locked_title')}</h2>
        <p className="mt-1 text-sm text-gray-500">{done ? t('lg.unlocked_sub') : t('lg.locked_sub')}</p>
        {!done && <p className="mt-3 font-display text-4xl font-black tabular-nums" style={{ color: RED }}>{mm}:{ss}</p>}
        <div className="mt-5 flex flex-col gap-2">
          <a href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="rounded-xl py-3 font-semibold text-white" style={{ background: RED }}>{t('lg.reset')}</a>
          <button onClick={onClose} className="rounded-xl border py-2.5 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>{done ? t('lg.try_again') : t('lg.ok')}</button>
        </div>
        <p className="mt-3 text-[11px] text-gray-400">{t('lg.why')}</p>
      </div>
    </div>
  )
}
