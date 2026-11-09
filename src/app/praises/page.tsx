import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import PraiseCard from '@/components/PraiseCard'
import Avatar from '@/components/Avatar'
import { cardStyle } from '@/components/adminStyles'
import { PRAISE_TYPES, type PraiseKind } from '@/lib/praises'
import { fmtDateTime } from '@/lib/guardTime'
import { Sparkles } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { isNonAcademic } from '@/lib/academicRoles'

type PersonRef = { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null

function personName(p: PersonRef) {
  const one = Array.isArray(p) ? p[0] : p
  return one?.full_name || one?.email || '—'
}

export default async function PraisesPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
      >
        <Sparkles size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('grades.79')}
        </h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
    </div>
  )

  const empty = (text: string) => (
    <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
      {text}
    </div>
  )

  // ===== СТУДЕНТ =====
  if (profile.role === 'student') {
    const { data: rows } = await supabase
      .from('praises')
      .select('*, profiles!praises_sender_id_fkey(full_name, email)')
      .eq('student_id', user.id)
      .order('created_at', { ascending: false })

    const list = rows ?? []

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(list.length > 0 ? t('grades.80', { length: list.length }) : t('grades.81'))}
          {list.length === 0 ? (
            empty(t('grades.82'))
          ) : (
            <div className="flex flex-col gap-3">
              {list.map((p, i) => (
                <PraiseCard
                  key={p.id}
                  kind={p.kind}
                  comment={p.comment}
                  createdAt={p.created_at}
                  senderName={personName(p.profiles as PersonRef)}
                  index={i}
                />
              ))}
            </div>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== РОДИТЕЛЬ =====
  if (profile.role === 'parent') {
    if (!profile.child_id) {
      return (
        <AppShell {...shell}>
          <div className={wrap}>
            {header(t('grades.83'))}
            {empty(t('grades.84'))}
          </div>
        </AppShell>
      )
    }

    const { data: rows } = await supabase
      .from('praises')
      .select('*, profiles!praises_sender_id_fkey(full_name, email)')
      .eq('student_id', profile.child_id)
      .order('created_at', { ascending: false })

    const list = rows ?? []

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(list.length > 0 ? t('grades.80', { length: list.length }) : t('grades.83'))}
          {list.length === 0 ? (
            empty(t('grades.82'))
          ) : (
            <div className="flex flex-col gap-3">
              {list.map((p, i) => (
                <PraiseCard
                  key={p.id}
                  kind={p.kind}
                  comment={p.comment}
                  createdAt={p.created_at}
                  senderName={personName(p.profiles as PersonRef)}
                  index={i}
                />
              ))}
            </div>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== ПРЕПОДАВАТЕЛЬ: история отправленных =====
  if (profile.role === 'teacher') {
    const { data: rows } = await supabase
      .from('praises')
      .select('*, profiles!praises_student_id_fkey(full_name, email, avatar_url)')
      .eq('sender_id', user.id)
      .order('created_at', { ascending: false })

    const list = rows ?? []

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(list.length > 0 ? t('grades.85', { length: list.length }) : t('grades.86'))}
          {list.length === 0 ? (
            empty(t('grades.87'))
          ) : (
            <div className="overflow-hidden rounded-xl border" style={cardStyle}>
              {list.map((p, i) => {
                const student = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
                const type = PRAISE_TYPES[p.kind as PraiseKind] ?? PRAISE_TYPES.excellent_work
                const Icon = type.Icon
                const name = student?.full_name || student?.email || '—'
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 px-4 py-3"
                    style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                  >
                    <Avatar name={name} role="student" avatarUrl={student?.avatar_url ?? null} size={36} />
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ background: type.bg, color: type.color }}
                    >
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{name}</div>
                      <div className="truncate text-xs text-gray-500">
                        {t(type.label)}{p.comment ? ` · ${p.comment}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-xs text-gray-400">{fmtDateTime(p.created_at, lang)}</div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== АДМИН: все похвалы по колледжу =====
  const { data: rows } = await supabase
    .from('praises')
    .select('*, profiles!praises_student_id_fkey(full_name, email, avatar_url), sender:profiles!praises_sender_id_fkey(full_name, email)')
    .order('created_at', { ascending: false })
    .limit(50)

  const list = rows ?? []

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {header(list.length > 0 ? t('grades.88', { length: list.length }) : t('grades.89'))}
        {list.length === 0 ? (
          empty(t('grades.90'))
        ) : (
          <div className="overflow-hidden rounded-xl border" style={cardStyle}>
            {list.map((p, i) => {
              const student = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
              const sender = Array.isArray((p as { sender: unknown }).sender)
                ? (p as unknown as { sender: { full_name: string | null; email: string | null }[] }).sender[0]
                : (p as unknown as { sender: { full_name: string | null; email: string | null } }).sender
              const type = PRAISE_TYPES[p.kind as PraiseKind] ?? PRAISE_TYPES.excellent_work
              const Icon = type.Icon
              const studentName = student?.full_name || student?.email || '—'
              const senderName = sender?.full_name || sender?.email || '—'
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-3 px-4 py-3"
                  style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: type.bg, color: type.color }}
                  >
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{studentName}</div>
                    <div className="truncate text-xs text-gray-500">
                      {t('grades.91', { label: t(type.label), senderName })}
                    </div>
                  </div>
                  <div className="shrink-0 text-xs text-gray-400">{fmtDateTime(p.created_at, lang)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
