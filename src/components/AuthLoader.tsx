'use client'

const ORBIT_LETTERS = ['N', 'A', 'R', 'O', 'Z']
const RADIUS = 88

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

      <div className="relative flex flex-col items-center gap-10">
        <div className="relative" style={{ width: RADIUS * 2 + 60, height: RADIUS * 2 + 60 }}>
          <div className="auth-orbit-ring absolute inset-0">
            {ORBIT_LETTERS.map((ch, i) => {
              const angle = i * (360 / ORBIT_LETTERS.length)
              return (
                <span
                  key={i}
                  className="auth-orbit-letter"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-${RADIUS}px) rotate(-${angle}deg)`,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: '2.1rem',
                    color: '#fff',
                  }}
                >
                  {ch}
                </span>
              )
            })}
          </div>

          <div
            className="auth-x-glow-pulse absolute left-1/2 top-1/2"
            style={{
              transform: 'translate(-50%, -50%)',
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '4.5rem',
              color: 'var(--color-bg)',
            }}
          >
            X
          </div>
        </div>

        <div className="auth-bar-track h-[3px] w-40 rounded-full" style={{ background: 'rgba(255,255,255,0.22)' }}>
          <div className="auth-bar-fill h-full w-full rounded-full bg-white" />
        </div>
      </div>
    </div>
  )
}
