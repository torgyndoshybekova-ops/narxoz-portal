'use client'

const LETTERS = ['N', 'A', 'R', 'X', 'O', 'Z']

export default function AuthLoader({ exiting = false }: { exiting?: boolean }) {
  return (
    <div
      className={'fixed inset-0 z-[100] flex items-center justify-center overflow-hidden' + (exiting ? ' auth-loader-exit' : '')}
      style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))' }}
      aria-hidden
    >
      <div className="auth-pattern-bg pointer-events-none absolute inset-0" />

      <span
        className="admin-float auth-ghost-x pointer-events-none absolute select-none"
        style={{ fontSize: '38rem', lineHeight: 1, right: '-6rem', top: '-8rem' }}
      >
        X
      </span>

      <div className="relative flex flex-col items-center gap-6">
        <div
          className="flex items-baseline text-6xl font-bold tracking-tight sm:text-7xl"
          style={{ fontFamily: 'var(--font-display)', fontWeight: 700, perspective: '600px' }}
        >
          {LETTERS.map((ch, i) => {
            const isX = ch === 'X'
            return (
              <span
                key={i}
                className={isX ? 'auth-x-pulse' : 'auth-letter-3d'}
                style={{
                  animationDelay: isX ? undefined : `${i * 110}ms`,
                  color: isX ? 'var(--color-bg)' : '#fff',
                }}
              >
                {ch}
              </span>
            )
          })}
        </div>
        <div className="auth-bar-track h-[3px] w-40 rounded-full" style={{ background: 'rgba(255,255,255,0.22)' }}>
          <div className="auth-bar-fill h-full w-full rounded-full bg-white" />
        </div>
      </div>
    </div>
  )
}
