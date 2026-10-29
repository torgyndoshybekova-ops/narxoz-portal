'use client'

import { useI18n } from '@/lib/i18n/client'
import { LANGS, type Lang } from '@/lib/i18n/dict'

const LABELS: Record<Lang, string> = { ru: 'RU', kk: 'ҚАЗ', en: 'EN' }

// Переключатель языка: «ползунок» плавно перемещается между вариантами
export default function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { lang, setLang } = useI18n()
  const index = LANGS.indexOf(lang)

  return (
    <div
      role="group"
      aria-label="Language"
      className={`no-print relative inline-grid grid-cols-3 rounded-full border p-0.5 text-xs font-semibold ${className}`}
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <span
        aria-hidden
        className="absolute top-0.5 bottom-0.5 left-0.5 rounded-full"
        style={{
          width: 'calc((100% - 4px) / 3)',
          transform: `translateX(${index * 100}%)`,
          transition: 'transform 320ms cubic-bezier(.4,0,.2,1)',
          background: 'var(--color-primary)',
        }}
      />
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={l === lang}
          className="relative z-10 min-w-[44px] rounded-full px-3 py-1.5 transition-colors duration-300"
          style={{ color: l === lang ? '#fff' : 'var(--color-ink)' }}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  )
}
