'use client'

// Анимация входа замками. Один замок — обычный вход; два — вход с двухфакторной защитой:
// первый открывается паролем, второй — кодом из приложения.
//   busy   — проверяем (вокруг бежит кольцо, замок «дышит»)
//   closed — ждёт ключа (иногда покачивается)
//   open   — открылся: дужка откидывается, замочная скважина превращается в галочку, искры
export type LockState = 'closed' | 'busy' | 'open'

function Lock({ state, delay = 0, enter = false, settled = false }: { state: LockState; delay?: number; enter?: boolean; settled?: boolean }) {
  return (
    <div className={`lk lk-${state}${enter ? ' lk-enter' : ''}${settled ? ' lk-settled' : ''}`} style={{ ['--lk-d' as string]: `${delay}ms` }}>
      <svg viewBox="0 0 120 160" width="96" height="128" aria-hidden>
        {/* кольцо загрузки */}
        <circle className="lk-ring" cx="60" cy="100" r="56" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="3" strokeDasharray="40 22" strokeLinecap="round" />
        {/* дужка */}
        <g className="lk-shackle">
          <path d="M34 82 V54 a26 26 0 0 1 52 0 V82" fill="none" style={{ stroke: 'var(--lk-fg, #fff)' }} strokeWidth="11" strokeLinecap="round" />
        </g>
        {/* корпус */}
        <g className="lk-body">
          <rect x="16" y="76" width="88" height="70" rx="16" style={{ fill: 'var(--lk-fg, #fff)' }} />
          <rect x="16" y="76" width="88" height="70" rx="16" fill="url(#lkShine)" style={{ opacity: 'var(--lk-shine, .5)' }} />
          {/* замочная скважина */}
          <g className="lk-hole">
            <circle cx="60" cy="104" r="8" style={{ fill: 'var(--lk-hole, var(--color-primary))' }} />
            <rect x="56" y="106" width="8" height="18" rx="4" style={{ fill: 'var(--lk-hole, var(--color-primary))' }} />
          </g>
          {/* галочка вместо скважины */}
          <path className="lk-check" d="M44 111 l11 11 l22 -24" fill="none" style={{ stroke: 'var(--lk-check, #16803D)' }} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
        </g>
        <defs>
          <linearGradient id="lkShine" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#E9E4DF" />
          </linearGradient>
        </defs>
      </svg>
      {/* искры при открытии */}
      <span className="lk-sparks" aria-hidden>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} style={{ ['--a' as string]: `${i * 36}deg` }} />
        ))}
      </span>
    </div>
  )
}

export function MiniLocks({ second }: { second: LockState }) {
  return (
    <span className="lk-mini" aria-hidden>
      <Lock state="open" settled />
      <span className="lk-link lk-settled" data-on="1" style={{ width: 14, marginTop: 8 }}><span /></span>
      <Lock state={second} />
    </span>
  )
}

// settledFirst — первый замок уже был открыт раньше (на странице кода): без повторной анимации
export default function LockLoader({ locks, caption, settledFirst = false }: { locks: LockState[]; caption?: string; settledFirst?: boolean }) {
  const two = locks.length > 1
  return (
    <div
      className="lk-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 overflow-hidden"
      style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark, #8E0F1E))' }}
      role="status"
      aria-live="polite"
    >
      <div className="auth-pattern-bg pointer-events-none absolute inset-0" />
      <div className="lk-stage relative flex items-center">
        <Lock state={locks[0]} settled={settledFirst} />
        {/* второй замок всегда в разметке: при переходе «один → два» место раскрывается плавно */}
        <div className="lk-second" data-on={two ? '1' : '0'} aria-hidden={!two}>
          {/* цепочка между замками: заполняется, когда первый открыт */}
          <div className={`lk-link mx-2 sm:mx-4${settledFirst ? ' lk-settled' : ''}`} data-on={locks[0] === 'open' ? '1' : '0'}>
            <span />
          </div>
          {two && <Lock state={locks[1]} enter delay={250} />}
        </div>
      </div>
      {caption && (
        <p key={caption} className="lk-caption relative px-6 text-center text-base font-medium text-white sm:text-lg">
          {caption}
        </p>
      )}
    </div>
  )
}
