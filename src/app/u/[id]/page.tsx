import Link from 'next/link'
import PraiseButton from '@/components/PraiseButton'
import { redirect } from 'next/navigation'
import { ArrowLeft, Lock, MessageCircle, Pencil, CalendarDays, GraduationCap, Users, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { getI18n } from '@/lib/i18n/server'
import { fmtDayMonth } from '@/lib/i18n/units'
import type { Key } from '@/lib/i18n/dict'

type Role = 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library'
type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

const ROLE_KEY: Record<string, Key> = {
  admin: 'role.admin', teacher: 'role.teacher', student: 'role.student',
  parent: 'role.parent', guard: 'role.guard', library: 'role.library', director: 'role.director', deputy: 'role.deputy', educator: 'role.educator', registrar: 'role.registrar', canteen: 'role.canteen', smm: 'role.smm', nurse: 'role.nurse', psychologist: 'role.psychologist', social_ped: 'role.social_ped', tech: 'role.tech', janitor: 'role.janitor',
}
const ROLE_TONE: Record<string, { bg: string; fg: string }> = {
  admin: { bg: '#1C1B1A', fg: '#fff' },
  teacher: { bg: 'var(--tint-red)', fg: 'var(--color-primary)' },
  student: { bg: 'var(--tint-neutral)', fg: 'var(--color-ink)' },
  parent: { bg: 'var(--tint-amber)', fg: '#B45309' },
  guard: { bg: 'var(--tint-blue)', fg: '#1D4E89' },
  library: { bg: 'var(--tint-green)', fg: '#0F6B4A' },
  director: { bg: '#3B0A14', fg: '#FFD7DE' },
  deputy: { bg: 'var(--tint-blue)', fg: '#1E3A8A' },
  educator: { bg: 'var(--tint-amber)', fg: '#9A3412' },
  registrar: { bg: 'var(--tint-green)', fg: '#0F5132' },
  canteen: { bg: 'var(--tint-amber)', fg: '#9A5B13' },
  smm: { bg: '#F3EEFF', fg: '#6D28D9' },
  nurse: { bg: 'var(--tint-red)', fg: '#B91C1C' },
  psychologist: { bg: 'var(--tint-blue)', fg: '#0E7490' },
  social_ped: { bg: 'var(--tint-green)', fg: '#15803D' },
  tech: { bg: 'var(--tint-blue)', fg: '#2563EB' },
  janitor: { bg: 'var(--tint-blue)', fg: '#0E7490' },
}

export default async function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: me } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!me) redirect('/login')

  const isUuid = /^[0-9a-f-]{36}$/i.test(id)
  const { data: p } = isUuid
    ? await supabase.from('profiles').select('id, full_name, role, avatar_url, created_at, groups!profiles_group_id_fkey(name)').eq('id', id).maybeSingle()
    : { data: null }

  const shell = (body: React.ReactNode) => (
    <AppShell role={me.role as Role} userName={me.full_name || me.email} avatarUrl={me.avatar_url}>
      <div className="mx-auto w-full max-w-2xl p-4 sm:p-8">{body}</div>
    </AppShell>
  )

  if (!p) {
    return shell(
      <div className="rounded-2xl border p-10 text-center text-gray-500" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        {t('prof.not_found')}
      </div>
    )
  }

  const isSelf = p.id === user.id
  const groupName = first(p.groups as One<{ name: string }>)?.name ?? null

  // Скрыто ли «О себе»: решает БД (RLS + can_view_about)
  const { data: canView } = await supabase.rpc('can_view_about', { target: p.id })
  const { data: about } = canView
    ? await supabase.from('profile_about').select('bio, visibility, show_activity').eq('id', p.id).maybeSingle()
    : { data: null }
  const showActivity = canView && (about?.show_activity ?? true)

  const { data: dm } = await supabase.rpc('get_dm_contacts')
  const canMessage = ((dm || []) as { id: string }[]).some((c) => c.id === p.id)

  // Мероприятия, которые человек опубликовал (как лента в Instagram)
  let events: { id: string; title: string; starts_at: string; emoji: string; images: string[] | null }[] = []
  let eventCount = 0
  if (showActivity || isSelf) {
    const { data: ev, count } = await supabase
      .from('events')
      .select('id, title, starts_at, emoji, images', { count: 'exact' })
      .eq('created_by', p.id)
      .order('starts_at', { ascending: false })
      .limit(12)
    events = (ev || []) as typeof events
    eventCount = count ?? events.length
  }

  let teaches: string[] = []
  if (p.role === 'teacher') {
    const { data: ts } = await supabase.from('teacher_subjects').select('subjects(name)').eq('teacher_id', p.id)
    const names = ((ts || []) as unknown as { subjects: One<{ name: string }> }[])
      .map((r) => first(r.subjects)?.name)
      .filter((n): n is string => !!n)
    teaches = [...new Set(names)]
  }

  const name = p.full_name || '—'
  const tone = ROLE_TONE[p.role] ?? ROLE_TONE.student
  const since = p.created_at ? `${fmtDayMonth(new Date(p.created_at), lang)} ${new Date(p.created_at).getFullYear()}` : '—'

  const stats: { Icon: typeof Users; label: string; value: string }[] = [
    ...(groupName ? [{ Icon: Users, label: t('prof.stat_group'), value: groupName }] : []),
    { Icon: CalendarDays, label: t('prof.stat_events'), value: String(eventCount) },
    { Icon: Clock, label: t('prof.stat_since'), value: since },
  ]

  return shell(
    <div className="space-y-4">
      <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-[var(--color-ink)]">
        <ArrowLeft size={15} /> {t('prof.back')}
      </Link>

      <div className="overflow-hidden rounded-3xl border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        {/* обложка */}
        <div
          className="h-28 sm:h-36"
          style={{
            background:
              'radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--color-primary) 85%, #fff) 0%, var(--color-primary) 45%, color-mix(in srgb, var(--color-primary) 60%, #000) 100%)',
          }}
        />

        <div className="px-5 pb-6 sm:px-8">
          <div className="-mt-14 flex items-end justify-between gap-3 sm:-mt-16">
            <div className="rounded-full p-1" style={{ background: 'var(--color-surface)' }}>
              <Avatar name={name} role={p.role} size={112} avatarUrl={p.avatar_url} userId={p.id} />
            </div>
            <div className="flex items-center gap-2 pb-1">
              {isSelf ? (
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <Pencil size={14} /> {t('prof.edit')}
                </Link>
              ) : canMessage ? (
                <Link
                  href={`/messages/dm/${p.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white"
                  style={{ background: 'var(--color-primary)' }}
                >
                  <MessageCircle size={15} /> {t('prof.message')}
                </Link>
              ) : null}
              {!isSelf && p.role === 'student' && (me?.role === 'educator' || me?.role === 'admin') && (
                <PraiseButton studentId={p.id} studentName={name} />
              )}
            </div>
          </div>

          <div className="mt-3">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">{name}</h1>
            <span className="mt-1.5 inline-block rounded-full px-3 py-0.5 text-xs font-semibold" style={{ background: tone.bg, color: tone.fg }}>
              {t(ROLE_KEY[p.role] ?? 'role.student')}
            </span>
            {!isSelf && !canMessage && <p className="mt-2 text-xs text-gray-400">{t('prof.no_message')}</p>}
          </div>

          {/* счётчики */}
          <div className="mt-5 grid gap-px overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-border)', gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
            {stats.map((s) => (
              <div key={s.label} className="px-3 py-3 text-center" style={{ background: 'var(--color-surface)' }}>
                <div className="truncate text-base font-bold sm:text-lg">{s.value}</div>
                <div className="mt-0.5 flex items-center justify-center gap-1 text-[11px] uppercase tracking-wide text-gray-400">
                  <s.Icon size={11} /> {s.label}
                </div>
              </div>
            ))}
          </div>

          {/* о себе */}
          <div className="mt-5">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">{t('prof.about_title')}</h2>
            {!canView ? (
              <div className="flex items-start gap-3 rounded-2xl p-4" style={{ background: 'var(--color-bg)' }}>
                <Lock size={18} className="mt-0.5 shrink-0 text-gray-400" />
                <div>
                  <p className="text-sm font-semibold">{t('prof.hidden_title')}</p>
                  <p className="text-xs text-gray-500">{t('prof.hidden_text')}</p>
                </div>
              </div>
            ) : about?.bio ? (
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{about.bio}</p>
            ) : (
              <p className="text-sm text-gray-400">{isSelf ? t('prof.about_empty_self') : t('prof.about_empty')}</p>
            )}
          </div>

          {teaches.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">{t('prof.teaches')}</h2>
              <div className="flex flex-wrap gap-2">
                {teaches.map((n) => (
                  <span key={n} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium" style={{ background: 'var(--color-bg)' }}>
                    <GraduationCap size={12} /> {n}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* лента мероприятий в виде сетки */}
      {(showActivity || isSelf) ? (
        <div>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <CalendarDays size={15} /> {t('prof.activity')}
          </h2>
          {events.length === 0 ? (
            <p className="rounded-2xl border p-6 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>
              {t('prof.activity_empty')}
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {events.map((e) => {
                const img = e.images?.[0]
                return (
                  <Link
                    key={e.id}
                    href={`/events#event-${e.id}`}
                    className="group relative block aspect-square overflow-hidden rounded-xl"
                    style={{ background: 'var(--tint-red)' }}
                  >
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt={e.title} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-4xl">{e.emoji}</span>
                    )}
                    <span
                      className="absolute inset-x-0 bottom-0 p-2 pt-6 text-[11px] font-semibold leading-tight text-white"
                      style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.65), transparent)' }}
                    >
                      <span className="line-clamp-2">{e.title}</span>
                      <span className="mt-0.5 block text-[10px] font-normal opacity-80">{fmtDayMonth(new Date(e.starts_at), lang)}</span>
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      ) : canView ? (
        <p className="rounded-2xl border p-6 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>
          {t('prof.activity_hidden')}
        </p>
      ) : null}
    </div>
  )
}
