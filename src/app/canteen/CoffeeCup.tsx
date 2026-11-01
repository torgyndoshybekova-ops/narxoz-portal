'use client'

import { useId } from 'react'

// Чашка кофе: пар поднимается, кофе плавно наливается, на пенке — сердечко.
export default function CoffeeCup({ size = 120 }: { size?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className="cf-cup" width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <clipPath id={`cfi${id}`}>
          <path d="M26 46 h58 v4 c0 22 -11 36 -29 36 s-29 -14 -29 -36 z" />
        </clipPath>
        <linearGradient id={`cfc${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#B07A4F" />
          <stop offset="1" stopColor="#6B3E22" />
        </linearGradient>
      </defs>
      {/* пар */}
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".55">
        <path className="cf-steam cf-s1" d="M44 38 c-6 -7 6 -11 0 -18 c-5 -6 4 -9 1 -14" />
        <path className="cf-steam cf-s2" d="M56 38 c-6 -7 6 -11 0 -18 c-5 -6 4 -9 1 -14" />
        <path className="cf-steam cf-s3" d="M68 38 c-6 -7 6 -11 0 -18 c-5 -6 4 -9 1 -14" />
      </g>
      {/* блюдце */}
      <ellipse cx="56" cy="96" rx="40" ry="7" fill="#E9E1D8" />
      <ellipse cx="56" cy="94" rx="30" ry="4" fill="#F6F1EB" />
      {/* ручка */}
      <path d="M83 54 c14 -2 16 18 0 22" fill="none" stroke="#C41230" strokeWidth="6" strokeLinecap="round" />
      {/* чашка */}
      <path d="M24 44 h64 v6 c0 25 -13 40 -32 40 s-32 -15 -32 -40 z" fill="#C41230" />
      <g clipPath={`url(#cfi${id})`}>
        <rect x="20" y="46" width="72" height="44" fill="#FFF" />
        <rect className="cf-fill" x="20" y="46" width="72" height="44" fill={`url(#cfc${id})`} />
      </g>
      {/* пенка с сердечком */}
      <ellipse cx="55" cy="47" rx="28" ry="4.5" fill="#D8B48F" />
      <path className="cf-heart" d="M55 49.5 c-6 -3.5 -6 -7 -2.6 -7 c1.3 0 2.1 .8 2.6 1.6 c.5 -.8 1.3 -1.6 2.6 -1.6 c3.4 0 3.4 3.5 -2.6 7 z" fill="#FFF6EC" />
      {/* блик */}
      <path d="M32 56 c1 10 4 17 9 22" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
