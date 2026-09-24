'use client'

import { useEffect, useState, type ReactElement } from 'react'

type SlideRole = 'student' | 'teacher' | 'parent' | 'guard' | 'admin'

type Slide = {
  role: SlideRole
  title: string
  subtitle: string
  chipBg: string
  chipColor: string
}

const icons: Record<SlideRole, ReactElement> = {
  student: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5.5C4 4.67 4.67 4 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
      <path d="M20 5.5c0-.83-.67-1.5-1.5-1.5H13v16h5.5A1.5 1.5 0 0 0 20 18.5v-13Z" />
    </svg>
  ),
  teacher: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M9 3V2h6v1" />
      <path d="m9.5 13 2 2 3.5-4" />
    </svg>
  ),
  parent: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.3" />
      <path d="M3.5 20c0-3 2.5-5.2 5.5-5.2s5.5 2.2 5.5 5.2" />
      <path d="M15 15.3c2.2.3 3.9 2.1 3.9 4.7" />
    </svg>
  ),
  guard: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 5 6v5c0 4.4 3 8.4 7 10 4-1.6 7-5.6 7-10V6l-7-3Z" />
      <circle cx="12" cy="10.5" r="1.6" />
      <path d="M12 12.1V15" />
    </svg>
  ),
  admin: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 5 6v5c0 4.4 3 8.4 7 10 4-1.6 7-5.6 7-10V6l-7-3Z" />
      <path d="m9.5 12 1.8 1.8L15 10" />
    </svg>
  ),
}

const slides: Slide[] = [
  {
    role: 'student',
    title: 'Для студента',
    subtitle: 'Оценки, расписание и сообщения — всегда под рукой.',
    chipBg: '#EFEDE8',
    chipColor: '#4B4A47',
  },
  {
    role: 'teacher',
    title: 'Для преподавателя',
    subtitle: 'Журнал группы и оценки — за пару кликов.',
    chipBg: '#FCE4E8',
    chipColor: '#C41230',
  },
  {
    role: 'parent',
    title: 'Для родителя',
    subtitle: 'Успехи ребёнка видно сразу, без лишних вопросов.',
    chipBg: 'var(--tint-amber)',
    chipColor: '#B45309',
  },
  {
    role: 'guard',
    title: 'Для охранника',
    subtitle: 'Ключи от кабинетов и смены — под контролем.',
    chipBg: 'var(--tint-blue)',
    chipColor: '#1D4E89',
  },
  {
    role: 'admin',
    title: 'Для администратора',
    subtitle: 'Группы, приглашения и статистика колледжа — в одном месте.',
    chipBg: '#1C1B1A',
    chipColor: '#FFFFFF',
  },
]

export default function RoleShowcase({ variant = 'panel' }: { variant?: 'panel' | 'compact' }) {
  const [index, setIndex] = useState(0)
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setIndex((i) => (i + 1) % slides.length)
        setVisible(true)
      }, 300)
    }, 3800)
    return () => clearInterval(timer)
  }, [index])

  function goTo(i: number) {
    if (i === index) return
    setVisible(false)
    setTimeout(() => {
      setIndex(i)
      setVisible(true)
    }, 300)
  }

  const slide = slides[index]

  if (variant === 'compact') {
    return (
      <div
        className="lg:hidden flex items-center gap-3 mb-6 px-3 py-2.5 rounded-lg"
        style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
      >
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`}
          style={{ background: slide.chipBg, color: slide.chipColor }}
        >
          {icons[slide.role]}
        </div>
        <div className={`min-w-0 transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'}`}>
          <p className="text-sm font-medium truncate">{slide.title}</p>
          <p className="text-xs text-gray-500 truncate">{slide.subtitle}</p>
        </div>
        <div className="flex gap-1 ml-auto shrink-0">
          {slides.map((s, i) => (
            <button
              key={s.role}
              aria-label={s.title}
              onClick={() => goTo(i)}
              className="w-1.5 h-1.5 rounded-full transition-colors"
              style={{ background: i === index ? 'var(--color-primary)' : 'var(--color-border)' }}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-sm">
      <div
        className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}
        style={{ background: slide.chipBg, color: slide.chipColor }}
      >
        {icons[slide.role]}
      </div>
      <div className={`space-y-3 mt-6 transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}>
        <h1 className="font-display text-4xl font-bold leading-tight text-white">{slide.title}</h1>
        <p className="text-white/80">{slide.subtitle}</p>
      </div>
      <div className="flex gap-2 pt-6">
        {slides.map((s, i) => (
          <button
            key={s.role}
            aria-label={s.title}
            onClick={() => goTo(i)}
            className="h-1.5 rounded-full transition-all"
            style={{
              width: i === index ? 24 : 8,
              background: i === index ? '#fff' : 'rgba(255,255,255,0.35)',
            }}
          />
        ))}
      </div>
    </div>
  )
}
