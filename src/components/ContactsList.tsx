'use client'

import { useMemo, useState } from 'react'
import { Search, X, Mail, MessageCircle } from 'lucide-react'
import Avatar from '@/components/Avatar'

type Person = {
  id: string
  full_name: string | null
  email: string
  role: 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library'
  avatar_url?: string | null
  groups?: { name: string } | null
}

const sections: { role: Person['role']; label: string }[] = [
  { role: 'admin', label: 'Администрация' },
  { role: 'teacher', label: 'Преподаватели' },
  { role: 'student', label: 'Студенты' },
  { role: 'parent', label: 'Родители' },
  { role: 'guard', label: 'Охрана' },
  { role: 'library', label: 'Библиотека' },
]

const accentColors: Record<string, string> = {
  admin: '#1C1B1A',
  teacher: 'var(--color-primary)',
  student: '#8A8681',
  parent: '#B45309',
  guard: '#1D4E89',
  library: '#0F6B4A',
}

const roleBadgeLabel: Record<string, string> = {
  admin: 'Администратор',
  teacher: 'Преподаватель',
  student: 'Студент',
  parent: 'Родитель',
  guard: 'Охранник',
  library: 'Библиотекарь',
}

export default function ContactsList({
  people,
  messageableIds = [],
}: {
  people: Person[]
  messageableIds?: string[]
}) {
  const [query, setQuery] = useState('')
  const messageable = useMemo(() => new Set(messageableIds), [messageableIds])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return people
    return people.filter((p) => {
      const name = (p.full_name || '').toLowerCase()
      const email = (p.email || '').toLowerCase()
      return name.includes(q) || email.includes(q)
    })
  }, [people, query])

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
          placeholder="Поиск по имени..."
          className="w-full border rounded-md pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)' }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            aria-label="Очистить поиск"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {totalFound === 0 && (
        <p className="text-gray-400 text-sm">Никого не найдено по запросу «{query}».</p>
      )}

      {sections.map(({ role, label }) => {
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
                    className="group relative flex items-center gap-3.5 rounded-lg border pl-5 pr-4 py-4 overflow-hidden transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    <span
                      className="absolute left-0 top-0 bottom-0 w-1"
                      style={{ background: accentColors[p.role] || accentColors.student }}
                    />
                    <Avatar name={p.full_name || p.email} role={p.role} size={46} avatarUrl={p.avatar_url} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm truncate">{p.full_name || '—'}</p>
                        {p.groups?.name && (
                          <span
                            className="text-[0.65rem] font-medium px-1.5 py-0.5 rounded"
                            style={{ background: 'var(--color-bg)', color: '#8A8681' }}
                          >
                            Группа {p.groups.name}
                          </span>
                        )}
                      </div>
                      <p className="text-xs mb-1" style={{ color: accentColors[p.role] || accentColors.student }}>
                        {roleBadgeLabel[p.role]}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-gray-500 truncate">
                        <Mail size={12} className="shrink-0" />
                        <span className="truncate">{p.email}</span>
                      </p>
                    </div>

                    {canMessage && (
                      <a
                        href={`/messages/dm/${p.id}`}
                        aria-label={`Написать ${p.full_name || p.email}`}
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
    </div>
  )
}
