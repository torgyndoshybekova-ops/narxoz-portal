'use client'

import { useState } from 'react'
import { Check, X, ShieldCheck, Users } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'

// Заставка на входе/регистрации (логотип → NarxozIntro): что умеет каждая роль.
// Пункты списков хранятся одной строкой перевода, разделитель «|».
const RED = '#CC222D'
const INK = '#1C1B1A'

const GROUPS: { key: Key; roles: string[] }[] = [
  { key: 'ri.g_study', roles: ['student', 'parent', 'teacher'] },
  { key: 'ri.g_admin', roles: ['deputy', 'director', 'educator', 'registrar', 'admin'] },
  { key: 'ri.g_service', roles: ['nurse', 'psychologist', 'social_ped', 'library', 'canteen', 'guard', 'smm', 'tech', 'janitor'] },
]
// эти роли входят только со вторым фактором (как mfa_required_role в базе)
const MFA = new Set(['admin', 'director', 'deputy', 'educator', 'registrar', 'nurse', 'psychologist', 'social_ped'])
const ICON: Record<string, string> = {
  student: '🎓', parent: '👨‍👩‍👧', teacher: '👩‍🏫', deputy: '📋', director: '🏛️', educator: '🎉', registrar: '🗂️', admin: '🛡️',
  nurse: '🩺', psychologist: '💬', social_ped: '🤝', library: '📚', canteen: '☕', guard: '🔑', smm: '📣', tech: '🛠️', janitor: '🧹',
}

export function IntroRoles({ delay = 0 }: { delay?: number }) {
  const { t } = useI18n()
  const [role, setRole] = useState('student')
  const list = (k: string) => t(k as Key).split('|').filter(Boolean)

  return (
    <section className="intro-step mt-8 rounded-2xl border bg-white p-4 text-left shadow-sm sm:p-5" style={{ borderColor: '#EDE9E3', animationDelay: `${delay}s` }}>
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: '#FCEEF1', color: RED }}><Users size={20} /></span>
        <div className="min-w-0">
          <p className="font-semibold" style={{ color: INK }}>{t('ri.title')}</p>
          <p className="text-xs" style={{ color: '#6B6863' }}>{t('ri.hint')}</p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {GROUPS.map((g) => (
          <div key={g.key}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest" style={{ color: '#8A8680' }}>{t(g.key)}</p>
            <div className="flex flex-wrap gap-1.5" role="tablist">
              {g.roles.map((r) => {
                const on = r === role
                return (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setRole(r)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all hover:-translate-y-0.5"
                    style={on ? { background: RED, borderColor: RED, color: '#fff', boxShadow: '0 6px 16px rgba(204,34,45,.25)' } : { background: '#fff', borderColor: '#E7E4DE', color: '#4B4A47' }}
                  >
                    <span aria-hidden>{ICON[r]}</span> {t(`role.${r}` as Key)}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* key — карточка заново «въезжает» при смене роли */}
      <div key={role} className="intro-role-card mt-4 rounded-xl p-4" style={{ background: '#FAF9F7', border: '1px solid #EDE9E3' }}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xl" aria-hidden>{ICON[role]}</span>
          <p className="text-lg font-semibold" style={{ color: INK }}>{t(`role.${role}` as Key)}</p>
          {MFA.has(role) && (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: '#FFF4E5', color: '#B45309' }}>
              <ShieldCheck size={12} /> {t('ri.mfa')}
            </span>
          )}
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: '#15803D' }}>{t('ri.can')}</p>
            <ul className="space-y-1.5 text-sm" style={{ color: '#3F3D3A' }}>
              {list(`ri.${role}_can`).map((x, i) => (
                <li key={i} className="intro-li flex gap-2" style={{ animationDelay: `${0.05 + i * 0.06}s` }}>
                  <Check size={16} className="mt-0.5 shrink-0" style={{ color: '#15803D' }} /> {x}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: RED }}>{t('ri.cannot')}</p>
            <ul className="space-y-1.5 text-sm" style={{ color: '#3F3D3A' }}>
              {list(`ri.${role}_no`).map((x, i) => (
                <li key={i} className="intro-li flex gap-2" style={{ animationDelay: `${0.15 + i * 0.06}s` }}>
                  <X size={16} className="mt-0.5 shrink-0" style={{ color: RED }} /> {x}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
