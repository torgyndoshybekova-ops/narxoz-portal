import { adminOnly } from '@/lib/adminOnly'
import { createAdminClient } from '@/lib/supabase/admin'
import { done, failed } from '@/lib/feedback'
import { ShieldOff } from 'lucide-react'

// Сотрудник потерял телефон с приложением-аутентификатором: администратор сбрасывает второй фактор,
// при следующем входе человек настраивает приложение заново (для важных ролей это обязательно).
async function resetMfa(formData: FormData) {
  'use server'
  await adminOnly()
  const email = String(formData.get('email') || '').trim().toLowerCase().slice(0, 254)
  if (!email) return
  const admin = createAdminClient()
  const { data: p } = await admin.from('profiles').select('id').eq('email', email).maybeSingle()
  if (!p) failed('/admin#mfa-reset', 'fb.mfa_no_user')
  const { data: f, error } = await admin.auth.admin.mfa.listFactors({ userId: p.id })
  if (error) failed('/admin#mfa-reset', error.message)
  if (!f?.factors?.length) failed('/admin#mfa-reset', 'fb.mfa_none')
  for (const x of f.factors) {
    const { error: e } = await admin.auth.admin.mfa.deleteFactor({ userId: p.id, id: x.id })
    if (e) failed('/admin#mfa-reset', e.message)
  }
  await admin.from('notifications').insert({
    user_id: p.id,
    title: 'Двухфакторная защита сброшена',
    message: 'Администратор сбросил второй фактор. При следующем входе настройте приложение-аутентификатор заново.',
    link: '/profile#security',
  })
  done('/admin#mfa-reset', 'fb.mfa_reset', 'mfa-reset')
}
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CountUp from '@/components/CountUp'
import { cardStyle } from '@/components/adminStyles'
import {
  GraduationCap,
  Users,
  Heart,
  ShieldCheck,
  Layers,
  BookOpen,
  CalendarDays,
  KeyRound,
  UserCog,
  FileText,
  Key,
  Award,
  AlertTriangle,
  ArrowRight,
  Check,
} from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES, type Lang, type TFn } from '@/lib/i18n/dict'

const TZ = 'Asia/Almaty'

const d = (ms: number) => ({ ['--d' as string]: `${ms}ms` }) as React.CSSProperties

const roleLabel = (t: TFn): Record<string, string> => ({
  student: t('grades.95'),
  teacher: t('grades.18'),
  admin: t('adm.1'),
  parent: t('adm.2'),
  guard: t('adm.3'),
  library: t('adm.4'),
  director: t('role.director'),
  deputy: t('role.deputy'),
  educator: t('role.educator'),
  registrar: t('role.registrar'),
  canteen: t('role.canteen'),
})

function almatyHour() {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(new Date()))
}

function greeting(t: TFn) {
  const h = almatyHour()
  if (h < 5) return t('adm.5')
  if (h < 12) return t('adm.6')
  if (h < 18) return t('adm.7')
  return t('adm.8')
}

function dateLabel(lang: Lang) {
  const s = new Date().toLocaleDateString(LOCALES[lang], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: TZ,
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function todayNumber() {
  const wd = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: TZ }).format(new Date())
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd) + 1
}

function groupName(g: unknown): string {
  const x = Array.isArray(g) ? g[0] : g
  return (x as { name?: string } | null | undefined)?.name || '—'
}

function SectionTitle({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <h2
      className="admin-rise mb-3 text-lg font-semibold"
      style={{ fontFamily: 'var(--font-display)', ...d(delay) }}
    >
      {children}
    </h2>
  )
}

export default async function AdminHome() {
  await adminOnly()
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('full_name, email').eq('id', user.id).single()
  const firstName = profile?.full_name?.split(' ')[0] || profile?.email?.split('@')[0] || t('adm.9')

  const head = { count: 'exact' as const, head: true }
  const todayNum = todayNumber()

  const [
    students,
    teachers,
    parents,
    guards,
    groups,
    subjects,
    lessonsToday,
    activeInvites,
    pendingTheses,
    keysOut,
    guardsOnShift,
    recentInvites,
  ] = await Promise.all([
    supabase.from('profiles').select('*', head).eq('role', 'student'),
    supabase.from('profiles').select('*', head).eq('role', 'teacher'),
    supabase.from('profiles').select('*', head).eq('role', 'parent'),
    supabase.from('profiles').select('*', head).eq('role', 'guard'),
    supabase.from('groups').select('*', head),
    supabase.from('subjects').select('*', head),
    supabase.from('lessons').select('*', head).eq('day_of_week', todayNum),
    supabase.from('invite_codes').select('*', head).is('used_by', null),
    supabase.from('theses').select('*', head).eq('status', 'pending'),
    supabase.from('key_logs').select('*', head).is('returned_at', null),
    supabase.from('shifts').select('*', head).is('ended_at', null),
    supabase.from('invite_codes').select('*, groups(name)').order('created_at', { ascending: false }).limit(5),
  ])

  const lessonsTodayN = lessonsToday.count ?? 0
  const onShiftN = guardsOnShift.count ?? 0
  const pendingN = pendingTheses.count ?? 0
  const keysOutN = keysOut.count ?? 0

  const roleStats = [
    { label: t('adm.10'), value: students.count ?? 0, Icon: GraduationCap, bg: 'var(--tint-green)', fg: '#15803D' },
    { label: t('adm.11'), value: teachers.count ?? 0, Icon: Users, bg: 'var(--tint-red)', fg: 'var(--color-primary)' },
    { label: t('adm.12'), value: parents.count ?? 0, Icon: Heart, bg: 'var(--tint-amber)', fg: '#B45309' },
    { label: t('adm.13'), value: guards.count ?? 0, Icon: ShieldCheck, bg: 'var(--tint-blue)', fg: '#1D4E89' },
  ]

  const secondary = [
    { label: t('adm.14'), value: groups.count ?? 0, Icon: Layers, href: '/admin/groups' },
    { label: t('adm.15'), value: subjects.count ?? 0, Icon: BookOpen, href: '/admin/subjects' },
    { label: t('adm.16'), value: lessonsTodayN, Icon: CalendarDays, href: '/admin/schedule' },
    { label: t('adm.17'), value: activeInvites.count ?? 0, Icon: KeyRound, href: '/admin/invites' },
  ]

  const attention = [
    { n: pendingN, label: t('adm.18'), href: '/thesis', Icon: FileText },
    { n: keysOutN, label: t('adm.19'), href: '/guard/keys', Icon: Key },
  ].filter((a) => a.n > 0)

  const quick = [
    { label: t('adm.20'), href: '/admin/groups', Icon: Layers },
    { label: t('adm.21'), href: '/admin/subjects', Icon: BookOpen },
    { label: t('adm.22'), href: '/admin/invites', Icon: KeyRound },
    { label: t('adm.23'), href: '/admin/teachers', Icon: UserCog },
    { label: t('sched.15'), href: '/admin/schedule', Icon: CalendarDays },
    { label: t('adm.24'), href: '/guard/keys', Icon: Key },
    { label: t('adm.25'), href: '/thesis', Icon: FileText },
    { label: t('adm.26'), href: '/grades/finals', Icon: Award },
  ]

  const invites = recentInvites.data ?? []

  const chips = [
    { text: t('adm.27', { lessonsTodayN }) },
    { text: onShiftN > 0 ? t('adm.28', { onShiftN }) : t('adm.29') },
    ...(pendingN > 0 ? [{ text: t('adm.30', { pendingN }) }] : []),
  ]

  return (
    <div className="space-y-6 sm:space-y-8">
      <div
        className="admin-rise relative overflow-hidden rounded-2xl p-6 text-white sm:p-8"
        style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))' }}
      >
        <span
          aria-hidden
          className="admin-float pointer-events-none absolute -right-2 -top-10 select-none font-bold"
          style={{ fontFamily: 'var(--font-display)', fontSize: '12rem', lineHeight: 1, color: 'rgba(255,255,255,0.09)' }}
        >
          X
        </span>
        <span
          aria-hidden
          className="admin-shine pointer-events-none absolute inset-y-0 left-0 w-1/4"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)' }}
        />
        <div className="relative">
          <div className="text-xs font-medium uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.7)' }}>
            {dateLabel(lang)}
          </div>
          <h2 className="mt-1 break-words text-2xl font-bold sm:text-3xl" style={{ fontFamily: 'var(--font-display)' }}>
            {greeting(t)}, {firstName}
          </h2>
          <p className="mt-1 text-sm sm:text-base" style={{ color: 'rgba(255,255,255,0.85)' }}>
            {t('adm.31')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {chips.map((c) => (
              <span
                key={c.text}
                className="rounded-full px-3 py-1 text-xs font-medium"
                style={{ background: 'rgba(255,255,255,0.16)' }}
              >
                {c.text}
              </span>
            ))}
          </div>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {roleStats.map((s, i) => (
          <div
            key={s.label}
            className="admin-card admin-rise rounded-xl border p-4"
            style={{ ...cardStyle, ...d(100 + i * 80) }}
          >
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ background: s.bg, color: s.fg }}
            >
              <s.Icon size={20} />
            </div>
            <div className="mt-4 text-3xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              <CountUp value={s.value} delay={150 + i * 80} />
            </div>
            <div className="text-sm text-gray-500">{s.label}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {secondary.map((s, i) => (
          <Link
            key={s.label}
            href={s.href}
            className="admin-card admin-rise flex items-center gap-3 rounded-xl border p-3.5"
            style={{ ...cardStyle, ...d(420 + i * 60) }}
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{ background: 'var(--tint-neutral)', color: 'var(--color-primary)' }}
            >
              <s.Icon size={17} />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
                <CountUp value={s.value} delay={450 + i * 60} />
              </div>
              <div className="truncate text-xs text-gray-500">{s.label}</div>
            </div>
          </Link>
        ))}
      </section>

      <section>
        <SectionTitle delay={620}>{t('sched.66')}</SectionTitle>
        {attention.length === 0 ? (
          <div
            className="admin-rise flex items-center gap-3 rounded-xl border p-4"
            style={{ ...cardStyle, ...d(680) }}
          >
            <div
              className="flex h-9 w-9 items-center justify-center rounded-full"
              style={{ background: 'var(--tint-green)', color: '#15803D' }}
            >
              <Check size={18} />
            </div>
            <div>
              <div className="text-sm font-semibold">{t('adm.32')}</div>
              <div className="text-xs text-gray-500">{t('adm.33')}</div>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {attention.map((a, i) => (
              <Link
                key={a.href}
                href={a.href}
                className="admin-card admin-rise group relative flex items-center gap-3 overflow-hidden rounded-xl border p-4 pl-5"
                style={{ ...cardStyle, ...d(680 + i * 80) }}
              >
                <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: '#B45309' }} />
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: 'var(--tint-amber)', color: '#B45309' }}
                >
                  <a.Icon size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
                      {a.n}
                    </span>
                    <AlertTriangle size={14} style={{ color: '#B45309' }} />
                  </div>
                  <div className="text-sm text-gray-600">{a.label}</div>
                </div>
                <ArrowRight size={16} className="shrink-0 text-gray-400 transition-transform group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle delay={780}>{t('adm.34')}</SectionTitle>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {quick.map((q, i) => (
            <Link
              key={q.label}
              href={q.href}
              className="admin-card admin-rise group flex items-center gap-3 rounded-xl border p-3.5"
              style={{ ...cardStyle, ...d(840 + i * 45) }}
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
              >
                <q.Icon size={17} />
              </div>
              <span className="flex-1 truncate text-sm font-medium">{q.label}</span>
              <ArrowRight
                size={14}
                className="shrink-0 text-gray-400 transition-transform group-hover:translate-x-1"
              />
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="admin-rise mb-3 flex items-center justify-between" style={d(1200)}>
          <h2 className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
            {t('adm.35')}
          </h2>
          <Link href="/admin/invites" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
            {t('adm.36')}
          </Link>
        </div>
        <div className="admin-rise overflow-hidden rounded-xl border" style={{ ...cardStyle, ...d(1260) }}>
          {invites.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-gray-500">{t('adm.37')}</p>
          )}
          {invites.map((inv, i) => {
            const used = !!inv.used_by
            const expired = !used && inv.expires_at && new Date(inv.expires_at) < new Date()
            const status = used
              ? { label: t('adm.38'), bg: 'var(--tint-neutral)', color: '#57534E' }
              : expired
                ? { label: t('adm.39'), bg: 'var(--tint-red)', color: '#C41230' }
                : { label: t('adm.40'), bg: 'var(--tint-green)', color: '#15803D' }
            return (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
                style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-sm font-semibold tracking-wide">{inv.code}</div>
                  <div className="truncate text-xs text-gray-500">
                    {roleLabel(t)[inv.role] || inv.role}
                    {inv.role === 'student' ? ` · ${groupName(inv.groups)}` : ''}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={{ background: status.bg, color: status.color }}
                >
                  {status.label}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section id="mfa-reset" className="rounded-xl border p-4" style={cardStyle}>
        <h2 className="flex items-center gap-2 font-semibold"><ShieldOff size={17} /> {t('mfa.reset_title')}</h2>
        <p className="mt-1 text-sm text-gray-500">{t('mfa.reset_hint')}</p>
        <form action={resetMfa} className="mt-3 flex flex-wrap gap-2">
          <input name="email" type="email" required placeholder="name@narxoz.kz" className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }} />
          <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('mfa.reset_btn')}</button>
        </form>
      </section>
    </div>
  )
}
