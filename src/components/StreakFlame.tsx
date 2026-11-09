import { useId } from 'react'

// Огонёк серии дней — живой персонаж в стиле Duolingo: глаза моргают, сам покачивается.
//   mood="happy" — обычное состояние (карточка в профиле)
//   mood="cheer" — радуется и подпрыгивает (экран-праздник)
//   mood="sleep" — серии нет: серый, спит, над ним «z»
// ignite — появление: огонёк «вспыхивает» из искры (delay в секундах).
// Без хуков состояния — подходит и для серверных, и для клиентских компонентов.
type Mood = 'happy' | 'cheer' | 'sleep'

export default function StreakFlame({ size = 120, mood = 'happy', ignite = false, delay = 0, className = '' }: { size?: number; mood?: Mood; ignite?: boolean; delay?: number; className?: string }) {
  const id = useId().replace(/:/g, '')
  const sleep = mood === 'sleep'
  return (
    <span
      className={`sf sf-${mood}${ignite ? ' sf-ignite' : ''} ${className}`}
      style={{ width: size, height: size * (140 / 120), ['--sf-delay' as string]: `${delay}s` }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 140" width="100%" height="100%">
        <defs>
          <linearGradient id={`${id}o`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={sleep ? '#9CA3AF' : '#E8452C'} />
            <stop offset=".5" stopColor={sleep ? '#B8BEC6' : '#FF7A1A'} />
            <stop offset="1" stopColor={sleep ? '#D1D5DB' : '#FFB020'} />
          </linearGradient>
          <linearGradient id={`${id}i`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={sleep ? '#E5E7EB' : '#FFD25A'} />
            <stop offset="1" stopColor={sleep ? '#F3F4F6' : '#FFF4C2'} />
          </linearGradient>
          <radialGradient id={`${id}g`}>
            <stop offset="0" stopColor="#FF8A1A" stopOpacity=".55" />
            <stop offset="1" stopColor="#FF8A1A" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* тёплое свечение позади */}
        {!sleep && <ellipse className="sf-glow" cx="60" cy="96" rx="58" ry="46" fill={`url(#${id}g)`} />}

        <g className="sf-body">
          <path d="M60 6C66 26 92 40 98 70c6 32-14 62-38 62-26 0-42-20-40-46 2-20 14-30 20-40 2 12 8 18 14 20-4-20-2-42 6-60z" fill={`url(#${id}o)`} />
          <g className="sf-inner">
            <path d="M60 62c6 14 22 22 22 40 0 16-10 24-22 24-14 0-22-10-22-22 0-10 6-16 10-20 2 6 6 10 10 11-3-11-2-23 2-33z" fill={`url(#${id}i)`} />
          </g>

          {/* мордочка */}
          {sleep ? (
            <g fill="none" stroke="#6B7280" strokeWidth="2.6" strokeLinecap="round">
              <path d="M47 104q4.5 3.5 9 0" />
              <path d="M64 104q4.5 3.5 9 0" />
              <path d="M57.5 114q2.5 1.6 5 0" />
            </g>
          ) : (
            <g>
              <ellipse cx="45" cy="112" rx="5" ry="3" fill="#FF8FA3" opacity=".7" />
              <ellipse cx="75" cy="112" rx="5" ry="3" fill="#FF8FA3" opacity=".7" />
              <g className="sf-eyes">
                <ellipse cx="51.5" cy="102" rx="4.2" ry="6" fill="#3B1A0B" />
                <ellipse cx="68.5" cy="102" rx="4.2" ry="6" fill="#3B1A0B" />
                <circle cx="53" cy="99.5" r="1.6" fill="#fff" />
                <circle cx="70" cy="99.5" r="1.6" fill="#fff" />
              </g>
              {mood === 'cheer' ? (
                <path d="M53.5 110.5q6.5 9 13 0z" fill="#3B1A0B" stroke="#3B1A0B" strokeWidth="1.6" strokeLinejoin="round" />
              ) : (
                <path d="M54.5 111q5.5 5 11 0" fill="none" stroke="#3B1A0B" strokeWidth="2.6" strokeLinecap="round" />
              )}
            </g>
          )}
        </g>

        {sleep && (
          <g className="sf-z" fill="#9CA3AF" fontWeight="800" fontFamily="system-ui, sans-serif">
            <text x="88" y="30" fontSize="16">z</text>
            <text x="100" y="16" fontSize="11">z</text>
          </g>
        )}
      </svg>
    </span>
  )
}
