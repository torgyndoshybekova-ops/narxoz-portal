'use client'

const LETTERS = ['N', 'A', 'R', 'X', 'O', 'Z']
const RADIUS = 150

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
        <div style={{ perspective: '760px', width: 1, height: '1.1em' }}>
          <div
            className="auth-carousel"
            style={{ transformStyle: 'preserve-3d', position: 'relative', width: 1, height: '100%' }}
          >
            {LETTERS.map((ch, i) => {
              const angle = i * (360 / LETTERS.length)
              const isX = ch === 'X'
              return (
                <span
                  key={i}
                  className={'auth-carousel-letter' + (isX ? ' auth-x-glow-pulse' : '')}
                  style={{
                    transform: `translate(-50%, -50%) rotateY(${angle}deg) translateZ(${RADIUS}px)`,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 'clamp(2.5rem, 8vw, 4.5rem)',
                    color: isX ? 'var(--color-bg)' : '#fff',
                  }}
                >
                  {ch}
                </span>
              )
            })}
          </div>
        </div>

        <div className="auth-bar-track h-[3px] w-40 rounded-full" style={{ background: 'rgba(255,255,255,0.22)' }}>
          <div className="auth-bar-fill h-full w-full rounded-full bg-white" />
        </div>
      </div>
    </div>
  )
}
