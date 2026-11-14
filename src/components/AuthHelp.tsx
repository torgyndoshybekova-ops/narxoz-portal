'use client'

import { useState } from 'react'
import { ChevronDown, LifeBuoy, Phone, Mail } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { COLLEGE } from '@/lib/college'

// Подсказки прямо на страницах входа: шаги регистрации и «Застряли? Куда обратиться».
// tone="dark" — белым по красной панели (широкий экран), "light" — под формой (телефон).
export default function AuthHelp({ topics, tone = 'dark', steps = false, contacts = false, className = '' }: {
  topics: number[]; tone?: 'dark' | 'light'; steps?: boolean; contacts?: boolean; className?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState<number | null>(null)
  const dark = tone === 'dark'
  const c = dark
    ? { box: 'rgba(255,255,255,.1)', line: 'rgba(255,255,255,.18)', text: '#fff', sub: 'rgba(255,255,255,.78)', num: 'rgba(255,255,255,.2)', icon: '#fff' }
    : { box: 'var(--color-surface)', line: 'var(--color-border)', text: 'var(--color-text)', sub: '#6B6863', num: 'var(--tint-red)', icon: 'var(--color-primary)' }

  return (
    <div className={`space-y-4 ${className}`}>
      {steps && (
        <ol className="space-y-2.5">
          {[1, 2, 3].map((n, i) => (
            <li key={n} className="ah-in flex items-start gap-3" style={{ animationDelay: `${0.15 + i * 0.1}s` }}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold" style={{ background: c.num, color: dark ? '#fff' : 'var(--color-primary)' }}>{n}</span>
              <span className="text-sm leading-snug" style={{ color: c.sub }}>
                <b style={{ color: c.text }}>{t(`ah.s${n}_t` as Key)}</b> — {t(`ah.s${n}_d` as Key)}
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="ah-in rounded-xl p-3 sm:p-4" style={{ background: c.box, border: dark ? 'none' : `1px solid ${c.line}`, animationDelay: steps ? '.5s' : '.15s' }}>
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold" style={{ color: c.text }}>
          <LifeBuoy size={16} style={{ color: c.icon }} /> {t('rh.title')}
        </p>
        <div>
          {topics.map((n) => {
            const on = open === n
            return (
              <div key={n} className="border-t first:border-t-0" style={{ borderColor: c.line }}>
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : n)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm font-medium" style={{ color: c.text }}>
                  {t(`rh.q${n}` as Key)}
                  <ChevronDown size={15} className="shrink-0 transition-transform duration-300" style={{ transform: on ? 'rotate(180deg)' : 'none', color: c.sub }} />
                </button>
                <div className="grid transition-all duration-300 ease-out" style={{ gridTemplateRows: on ? '1fr' : '0fr', opacity: on ? 1 : 0 }}>
                  <p className="overflow-hidden text-sm leading-relaxed" style={{ color: c.sub }}><span className="block pb-2.5">{t(`rh.a${n}` as Key)}</span></p>
                </div>
              </div>
            )
          })}
        </div>
        {contacts && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-3 text-sm" style={{ borderColor: c.line }}>
            <a href={`tel:${COLLEGE.phones[0].tel}`} className="inline-flex items-center gap-1.5 hover:underline" style={{ color: c.text }}>
              <Phone size={14} style={{ color: c.icon }} /> {COLLEGE.phones[0].label}
            </a>
            <a href={`mailto:${COLLEGE.email}`} className="inline-flex items-center gap-1.5 hover:underline" style={{ color: c.text }}>
              <Mail size={14} style={{ color: c.icon }} /> {COLLEGE.email}
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
