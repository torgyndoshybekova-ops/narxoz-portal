'use client'

import { useMemo, useState } from 'react'
import { Search, X, Mail, MessageCircle, Copy, Check, UserRound } from 'lucide-react'
import Avatar from '@/components/Avatar'
import { useI18n } from '@/lib/i18n/client'
import type { TFn } from '@/lib/i18n/dict'

type Person = {
  id: string
  full_name: string | null
  email: string
  role: 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library' | 'director' | 'deputy' | 'educator' | 'registrar' | 'canteen'
  avatar_url?: string | null
  group_id?: string | null
  groups?: { name: string } | null
}

const sections = (t: TFn): { role: Person['role']; label: string }[] => [
  { role: 'admin', label: t('msg.65') },
  { role: 'teacher', label: t('adm.43') },
  { role: 'student', label: t('adm.42') },
  { role: 'parent', label: t('adm.46') },
  { role: 'guard', label: t('msg.66') },
  { role: 'library', label: t('msg.67') },
]

const accentColors: Record<string, string> = {
  admin: '#1C1B1A',
  teacher: 'var(--color-primary)',
  student: '#8A8681',
  parent: '#B45309',
  guard: '#1D4E89',
  library: '#0F6B4A',
  director: '#8E0C22',
  deputy: '#1E3A8A',
  educator: '#9A3412',
  registrar: '#0F5132',
  canteen: '#9A5B13',
}

const roleBadgeLabel = (t: TFn): Record<string, string> => ({
  admin: t('adm.1'),
  teacher: t('grades.18'),
  student: t('grades.95'),
  parent: t('adm.2'),
  guard: t('adm.3'),
  library: t('adm.4'),
  director: t('role.director'),
  deputy: t('role.deputy'),
  educator: t('role.educator'),
  registrar: t('role.registrar'),
  canteen: t('role.canteen'),
})

type Filter = 'all' | 'mine' | 'teacher' | 'admin' | 'services'

export default function ContactsList({
  people,
  messageableIds = [],
  myGroupId = null,
  viewerId,
  teaching = {},
}: {
  people: Person[]
  messageableIds?: string[]
  myGroupId?: string | null
  viewerId?: string
  teaching?: Record<string, string[]>
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<Person | null>(null)
  const [copied, setCopied] = useState(false)
  const messageable = useMemo(() => new Set(messageableIds), [messageableIds])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const byFilter = people.filter((p) => {
      if (filter === 'mine') return !!myGroupId && p.group_id === myGroupId && p.id !== viewerId
      if (filter === 'teacher') return p.role === 'teacher'
      if (filter === 'admin') return p.role === 'admin'
      if (filter === 'services') return p.role === 'guard' || p.role === 'library' || p.role === 'canteen'
      return true
    })
    if (!q) return byFilter
    return byFilter.filter((p) => {
      const name = (p.full_name || '').toLowerCase()
      const email = (p.email || '').toLowerCase()
      return name.includes(q) || email.includes(q)
    })
  }, [people, query, filter, myGroupId, viewerId])

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: t('adm.41') },
    ...(myGroupId ? [{ id: 'mine' as Filter, label: t('msg.68') }] : []),
    { id: 'teacher', label: t('adm.43') },
    { id: 'admin', label: t('msg.65') },
    { id: 'services', label: t('msg.69') },
  ]

  async function copyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const totalFound = filtered.length

  return (
    <div className="space-y-9">
      <div className="relative max-w-sm">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('msg.70')}
          className="w-full border rounded-md pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            aria-label={t('msg.71')}
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="flex gap-2 flex-wrap">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className="px-3.5 py-1.5 rounded-full text-sm font-medium"
            style={
              filter === f.id
                ? { background: 'var(--color-primary)', color: '#fff' }
                : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }
            }
          >
            {f.label}
          </button>
        ))}
      </div>

      {totalFound === 0 && (
        <p className="text-gray-400 text-sm">{t('msg.72')}</p>
      )}

      {sections(t).map(({ role, label }) => {
        const group = filtered.filter((p) => p.role === role)
        if (group.length === 0) return null

        return (
          <div key={role}>
            <h2 className="font-medium text-sm text-gray-500 mb-3 flex items-center gap-2">
              {label}
              <span
                className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-xs font-medium"
                style={{ background: 'var(--color-bg)', color: '#8A8681' }}
              >
                {group.length}
              </span>
            </h2>

            <div className="grid sm:grid-cols-2 gap-3.5">
              {group.map((p) => {
                const canMessage = messageable.has(p.id)

                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setOpen(p)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setOpen(p) }}
                    className="group relative cursor-pointer flex items-center gap-3.5 rounded-lg border pl-5 pr-4 py-4 overflow-hidden transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    <span
                      className="absolute left-0 top-0 bottom-0 w-1"
                      style={{ background: accentColors[p.role] || accentColors.student }}
                    />
                    <Avatar name={p.full_name || p.email || '?'} role={p.role} size={46} avatarUrl={p.avatar_url} userId={p.id} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm truncate">{p.full_name || '—'}</p>
                        {p.groups?.name && (
                          <span
                            className="text-[0.65rem] font-medium px-1.5 py-0.5 rounded"
                            style={{ background: 'var(--color-bg)', color: '#8A8681' }}
                          >
                            {t('sched.32', { name: p.groups.name })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs mb-1" style={{ color: accentColors[p.role] || accentColors.student }}>
                        {roleBadgeLabel(t)[p.role]}
                      </p>
                      {p.email && (
                        <p className="flex items-center gap-1.5 text-xs text-gray-500 truncate">
                          <Mail size={12} className="shrink-0" />
                          <span className="truncate">{p.email}</span>
                        </p>
                      )}
                    </div>

                    {canMessage && (
                      <a
                        href={`/messages/dm/${p.id}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={t('msg.write_to', { name: p.full_name || p.email })}
                        className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors"
                        style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}
                      >
                        <MessageCircle size={17} />
                      </a>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}

      {open && (
        <div className="app-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4" onClick={() => setOpen(null)}>
          <div
            className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl p-6 space-y-4 text-center"
            style={{ background: 'var(--color-surface)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button onClick={() => setOpen(null)} aria-label={t('msg.47')} className="p-1 text-gray-400"><X size={20} /></button>
            </div>
            <div className="flex justify-center">
              <Avatar name={open.full_name || open.email || '?'} role={open.role} size={84} avatarUrl={open.avatar_url} userId={open.id} />
            </div>
            <div>
              <p className="font-display text-xl font-bold">{open.full_name || '—'}</p>
              <p className="text-sm" style={{ color: accentColors[open.role] }}>{roleBadgeLabel(t)[open.role]}</p>
              {open.groups?.name && <p className="text-xs text-gray-500 mt-1">{t('sched.32', { name: open.groups.name })}</p>}
            </div>
            {open.role === 'teacher' && (teaching[open.id]?.length ?? 0) > 0 && (
              <div className="text-left">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">{t('msg.73')}</p>
                <ul className="text-sm space-y-0.5">
                  {teaching[open.id].map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>
            )}
            {open.email && (
              <button type="button" onClick={() => copyEmail(open.email)} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md border text-sm" style={{ borderColor: 'var(--color-border)' }}>
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t('msg.74') : open.email}
              </button>
            )}
            <a href={`/u/${open.id}`} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md border text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
              <UserRound size={15} /> {t('prof.open')}
            </a>
            {messageable.has(open.id) ? (
              <a href={`/messages/dm/${open.id}`} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-medium" style={{ background: 'var(--color-primary)', color: '#fff' }}>
                <MessageCircle size={16} /> {t('msg.75')}
              </a>
            ) : open.id !== viewerId ? (
              <p className="text-xs text-gray-400">{t('msg.76')}</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
