'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Search, X, Mail, MessageCircle, Copy, Check, UserRound, ChevronDown, Users, Crown, GraduationCap } from 'lucide-react'
import Avatar from '@/components/Avatar'
import { useI18n } from '@/lib/i18n/client'
import type { TFn } from '@/lib/i18n/dict'

type Role = 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library' | 'director' | 'deputy' | 'educator' | 'registrar' | 'canteen' | 'smm' | 'nurse' | 'psychologist' | 'social_ped' | 'tech' | 'janitor'
type Person = {
  id: string
  full_name: string | null
  email: string
  role: Role
  avatar_url?: string | null
  group_id?: string | null
  child_id?: string | null
  is_group_monitor?: boolean | null
  groups?: { name: string } | null
}
export type ContactGroup = { id: string; name: string; homeroom_teacher_id: string | null }

// кто в какой раздел попадает
const STAFF: Role[] = ['director', 'deputy', 'educator', 'registrar', 'smm', 'admin']
// медпункт, психолог и соцпедагог — в «службах», рядом с библиотекой
const SERVICES: Role[] = ['nurse', 'psychologist', 'social_ped', 'tech', 'library', 'canteen', 'guard', 'janitor']

const accentColors: Record<string, string> = {
  admin: '#1C1B1A', teacher: 'var(--color-primary)', student: '#8A8681', parent: '#B45309', guard: '#1D4E89',
  library: '#0F6B4A', director: '#8E0C22', deputy: '#1E3A8A', educator: '#9A3412', registrar: '#0F5132', canteen: '#9A5B13', smm: '#6D28D9',
  nurse: '#B91C1C', psychologist: '#0E7490', social_ped: '#15803D', tech: '#2563EB', janitor: '#0E7490',
}

const roleBadgeLabel = (t: TFn): Record<string, string> => ({
  admin: t('adm.1'), teacher: t('grades.18'), student: t('grades.95'), parent: t('adm.2'), guard: t('adm.3'), library: t('adm.4'),
  director: t('role.director'), deputy: t('role.deputy'), educator: t('role.educator'), registrar: t('role.registrar'), canteen: t('role.canteen'), smm: t('role.smm'),
  nurse: t('role.nurse'), psychologist: t('role.psychologist'), social_ped: t('role.social_ped'), tech: t('role.tech'), janitor: t('role.janitor'),
})

type Filter = 'all' | 'mine' | 'groups' | 'teacher' | 'staff' | 'services'
const byName = (a: Person, b: Person) => (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '', 'ru')

export default function ContactsList({
  people,
  groups = [],
  messageableIds = [],
  myGroupIds = [],
  viewerId,
  teaching = {},
}: {
  people: Person[]
  groups?: ContactGroup[]
  messageableIds?: string[]
  myGroupIds?: string[]
  viewerId?: string
  teaching?: Record<string, string[]>
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<Person | null>(null)
  const [copied, setCopied] = useState(false)
  // раскрытые группы: свои — сразу
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(myGroupIds))
  const messageable = useMemo(() => new Set(messageableIds), [messageableIds])
  const mine = useMemo(() => new Set(myGroupIds), [myGroupIds])
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])

  const q = query.trim().toLowerCase()
  const match = (p: Person) => !q || (p.full_name || '').toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q)

  // группа человека: у студента — своя, у родителя — группа ребёнка
  const groupOf = (p: Person) => (p.role === 'parent' ? (p.child_id ? byId.get(p.child_id)?.group_id ?? null : null) : p.group_id ?? null)

  // каталог групп: студенты, родители, куратор; свои группы — первыми
  const directory = useMemo(() => {
    const rows = [...groups, { id: '', name: '', homeroom_teacher_id: null }].map((g) => {
      const students = people.filter((p) => p.role === 'student' && (p.group_id ?? '') === g.id)
        .sort((a, b) => Number(!!b.is_group_monitor) - Number(!!a.is_group_monitor) || byName(a, b))
      const parents = people.filter((p) => p.role === 'parent' && (groupOf(p) ?? '') === g.id).sort(byName)
      return { group: g, students, parents, curator: g.homeroom_teacher_id ? byId.get(g.homeroom_teacher_id) ?? null : null }
    }).filter((r) => r.students.length + r.parents.length > 0 || r.group.id)
    return rows.sort((a, b) =>
      Number(mine.has(b.group.id)) - Number(mine.has(a.group.id))
      || Number(!a.group.id) - Number(!b.group.id)
      || a.group.name.localeCompare(b.group.name, 'ru', { numeric: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, people, mine, byId])

  const showGroups = filter === 'all' || filter === 'groups' || filter === 'mine'
  const visibleGroups = directory
    .filter((r) => filter !== 'mine' || mine.has(r.group.id))
    .map((r) => ({ ...r, students: r.students.filter(match), parents: r.parents.filter(match) }))
    .filter((r) => !q || r.students.length + r.parents.length > 0)

  const section = (roles: Role[]) => people.filter((p) => roles.includes(p.role) && match(p)).sort(byName)
  const staff = filter === 'all' || filter === 'staff' ? section(STAFF) : []
  const teachers = filter === 'all' || filter === 'teacher' ? section(['teacher']) : []
  const services = filter === 'all' || filter === 'services' ? section(SERVICES) : []
  const totalFound = staff.length + teachers.length + services.length
    + (showGroups ? visibleGroups.reduce((s, r) => s + r.students.length + r.parents.length, 0) : 0)

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: t('adm.41') },
    ...(myGroupIds.length ? [{ id: 'mine' as Filter, label: myGroupIds.length > 1 ? t('ct.my_groups') : t('msg.68') }] : []),
    { id: 'groups', label: t('ct.groups') },
    { id: 'teacher', label: t('adm.43') },
    { id: 'staff', label: t('msg.65') },
    { id: 'services', label: t('msg.69') },
  ]

  function toggle(id: string) {
    setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function copyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const card = (p: Person, note?: string) => {
    const canMessage = messageable.has(p.id)
    return (
      <div
        key={p.id}
        role="button"
        tabIndex={0}
        onClick={() => setOpen(p)}
        onKeyDown={(e) => { if (e.key === 'Enter') setOpen(p) }}
        className="group relative cursor-pointer flex items-center gap-3.5 rounded-lg border pl-5 pr-4 py-3.5 overflow-hidden transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: accentColors[p.role] || accentColors.student }} />
        <Avatar name={p.full_name || p.email || '?'} role={p.role} size={42} avatarUrl={p.avatar_url} userId={p.id} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-sm truncate">{p.full_name || '—'}</p>
            {p.role === 'student' && p.is_group_monitor && (
              <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[0.65rem] font-semibold" style={{ background: 'var(--tint-amber)', color: '#B45309' }}>
                <Crown size={10} /> {t('ct.monitor')}
              </span>
            )}
          </div>
          <p className="text-xs truncate" style={{ color: accentColors[p.role] || accentColors.student }}>
            {note || roleBadgeLabel(t)[p.role]}
          </p>
          {p.email && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500 truncate">
              <Mail size={12} className="shrink-0" /><span className="truncate">{p.email}</span>
            </p>
          )}
        </div>
        {canMessage && (
          <Link
            href={`/messages/dm/${p.id}`}
            onClick={(e) => e.stopPropagation()}
            aria-label={t('msg.write_to', { name: p.full_name || p.email })}
            className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors"
            style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}
          >
            <MessageCircle size={17} />
          </Link>
        )}
      </div>
    )
  }

  const heading = (label: string, n: number, icon?: React.ReactNode) => (
    <h2 className="font-medium text-sm text-gray-500 mb-3 flex items-center gap-2">
      {icon}{label}
      <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-xs font-medium" style={{ background: 'var(--color-bg)', color: '#8A8681' }}>{n}</span>
    </h2>
  )

  return (
    <div className="space-y-8">
      <div className="relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('msg.70')}
          className="w-full border rounded-md pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: 'var(--color-border)', ['--tw-ring-color' as string]: 'var(--color-primary)', background: 'var(--color-surface)' }}
        />
        {query && (
          <button onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600" aria-label={t('msg.71')}>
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
            className="px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors"
            style={filter === f.id ? { background: 'var(--color-primary)', color: '#fff' } : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {totalFound === 0 && <p className="text-gray-400 text-sm">{t('msg.72')}</p>}

      {staff.length > 0 && (
        <section>
          {heading(t('msg.65'), staff.length)}
          <div className="grid sm:grid-cols-2 gap-3">{staff.map((p) => card(p))}</div>
        </section>
      )}

      {teachers.length > 0 && (
        <section>
          {heading(t('adm.43'), teachers.length)}
          <div className="grid sm:grid-cols-2 gap-3">
            {teachers.map((p) => {
              const subj = teaching[p.id] ?? []
              return card(p, subj.length ? subj.slice(0, 2).join(' · ') + (subj.length > 2 ? ` +${subj.length - 2}` : '') : undefined)
            })}
          </div>
        </section>
      )}

      {/* группы: каждая — раскрывающийся блок со студентами и родителями */}
      {showGroups && visibleGroups.length > 0 && (
        <section>
          {heading(t('ct.groups'), visibleGroups.filter((r) => r.group.id).length, <Users size={15} />)}
          <div className="space-y-2.5">
            {visibleGroups.map(({ group, students, parents, curator }) => {
              const isMine = mine.has(group.id)
              const isOpen = !!q || expanded.has(group.id)
              return (
                <div key={group.id || 'none'} className="ct-group rounded-xl border overflow-hidden" style={{ borderColor: isMine ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-surface)' }}>
                  <button type="button" onClick={() => toggle(group.id)} aria-expanded={isOpen}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.02]">
                    <span className="shrink-0 inline-flex items-center justify-center min-w-[3rem] h-10 px-2 rounded-lg font-display text-sm font-bold text-white"
                      style={{ background: group.id ? (isMine ? 'var(--color-primary)' : '#57534E') : '#A8A29E' }}>
                      {group.id ? group.name : '—'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{group.id ? t('sched.32', { name: group.name }) : t('ct.no_group')}</span>
                        {isMine && <span className="rounded px-1.5 py-0.5 text-[0.65rem] font-semibold" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>{t('ct.your_group')}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500 truncate">
                        <GraduationCap size={12} className="shrink-0" />
                        {t('ct.students_n', { n: students.length })}
                        {group.id && <> · {curator ? t('ct.curator', { name: curator.full_name || curator.email }) : t('ct.no_curator')}</>}
                      </span>
                    </span>
                    <ChevronDown size={18} className="shrink-0 text-gray-400 transition-transform duration-200" style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
                  </button>

                  {isOpen && (
                    <div className="ct-group-body border-t px-3 py-3 sm:px-4 space-y-4" style={{ borderColor: 'var(--color-border)' }}>
                      {students.length > 0 ? (
                        <div className="grid sm:grid-cols-2 gap-2.5">{students.map((p) => card(p))}</div>
                      ) : (
                        <p className="text-xs text-gray-400">{t('ct.no_students')}</p>
                      )}
                      {parents.length > 0 && (
                        <div>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('adm.46')} · {parents.length}</p>
                          <div className="grid sm:grid-cols-2 gap-2.5">
                            {parents.map((p) => {
                              const child = p.child_id ? byId.get(p.child_id) : null
                              return card(p, child ? t('ct.parent_of', { name: child.full_name || child.email }) : undefined)
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {services.length > 0 && (
        <section>
          {heading(t('msg.69'), services.length)}
          <div className="grid sm:grid-cols-2 gap-3">{services.map((p) => card(p))}</div>
        </section>
      )}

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
              <p className="text-sm" style={{ color: accentColors[open.role] }}>
                {roleBadgeLabel(t)[open.role]}{open.role === 'student' && open.is_group_monitor ? ` · ${t('ct.monitor')}` : ''}
              </p>
              {(() => {
                const gid = groupOf(open)
                const g = gid ? groups.find((x) => x.id === gid) : null
                const child = open.role === 'parent' && open.child_id ? byId.get(open.child_id) : null
                return (
                  <>
                    {g && <p className="text-xs text-gray-500 mt-1">{t('sched.32', { name: g.name })}</p>}
                    {child && <p className="text-xs text-gray-500">{t('ct.parent_of', { name: child.full_name || child.email })}</p>}
                  </>
                )
              })()}
            </div>
            {open.role === 'teacher' && (teaching[open.id]?.length ?? 0) > 0 && (
              <div className="text-left">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">{t('msg.73')}</p>
                <ul className="text-sm space-y-0.5">{teaching[open.id].map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            )}
            {open.email && (
              <button type="button" onClick={() => copyEmail(open.email)} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md border text-sm" style={{ borderColor: 'var(--color-border)' }}>
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t('msg.74') : open.email}
              </button>
            )}
            <Link href={`/u/${open.id}`} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md border text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
              <UserRound size={15} /> {t('prof.open')}
            </Link>
            {messageable.has(open.id) ? (
              <Link href={`/messages/dm/${open.id}`} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-medium" style={{ background: 'var(--color-primary)', color: '#fff' }}>
                <MessageCircle size={16} /> {t('msg.75')}
              </Link>
            ) : open.id !== viewerId ? (
              <p className="text-xs text-gray-400">{t('msg.76')}</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
