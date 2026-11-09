'use client'

import { DEFAULT_CUSTOM, hexToRgb, isDarkColor, rgba, type BgSettings } from '@/lib/background'

const X_TILE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'><path d='M18 18l20 20M38 18L18 38' stroke='%23FFFFFF' stroke-width='3' stroke-linecap='round' fill='none'/></svg>"

// Фон, который пользователь собрал сам: цвет, градиент или своя картинка, плюс узор, свечение и затемнение.
export default function CustomBackground({ settings }: { settings: BgSettings }) {
  const s = { ...DEFAULT_CUSTOM, ...settings }
  const dark = isDarkColor(s.color)
  const ink = dark ? '255,255,255' : '0,0,0'
  const accent = hexToRgb(s.accent)

  let base: React.CSSProperties
  if (s.mode === 'solid') base = { background: s.color }
  else if (s.mode === 'gradient') base = { background: `linear-gradient(${s.angle}deg, ${s.color}, ${s.color2})` }
  else base = { background: s.color }

  const pattern: React.CSSProperties | null =
    s.pattern === 'dots'
      ? { backgroundImage: `radial-gradient(rgba(${ink},0.9) 1px, transparent 1px)`, backgroundSize: '26px 26px', opacity: 0.08 }
      : s.pattern === 'grid'
        ? {
            backgroundImage: `linear-gradient(rgba(${ink},0.9) 1px, transparent 1px), linear-gradient(90deg, rgba(${ink},0.9) 1px, transparent 1px)`,
            backgroundSize: '40px 40px',
            opacity: 0.05,
          }
        : s.pattern === 'x'
          ? { backgroundImage: `url("${X_TILE}")`, backgroundSize: '56px 56px', opacity: dark ? 0.05 : 0.04, filter: dark ? undefined : 'invert(1)' }
          : null

  return (
    <div className="portal-bg fixed inset-0 pointer-events-none overflow-hidden z-0" style={{ ...base, height: '100lvh' }}>
      {s.mode === 'image' && s.image && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url("${s.image}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: s.blur ? `blur(${s.blur}px)` : undefined,
            transform: s.blur ? 'scale(1.08)' : undefined,
          }}
        />
      )}
      {s.glow && (
        <>
          <div className="absolute -top-40 -right-40 w-[42rem] h-[42rem]" style={{ background: `radial-gradient(closest-side, ${rgba(accent, 0.28)} 0%, ${rgba(accent, 0.28)} 30%, transparent 100%)` }} />
          <div className="absolute -bottom-40 -left-40 w-[36rem] h-[36rem]" style={{ background: `radial-gradient(closest-side, ${rgba(accent, 0.18)} 0%, ${rgba(accent, 0.18)} 30%, transparent 100%)` }} />
        </>
      )}
      {pattern && <div className="absolute inset-0" style={pattern} />}
      {s.dim > 0 && <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${s.dim / 100})` }} />}
    </div>
  )
}
