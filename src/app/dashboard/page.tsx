import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import DashboardHero from '@/components/DashboardHero'
import PortalRobot from '@/components/PortalRobot'
import { canUseAi } from '@/lib/aiRoles'
import CollegeFooter from '@/components/CollegeFooter'
import GradeBadge from '@/components/GradeBadge'
import InsightList from '@/components/InsightList'
import PraiseCard from '@/components/PraiseCard'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'
import { studentInsights, teacherInsights } from '@/lib/insights'
import {
  GraduationCap,
  Users,
  KeyRound,
  TrendingUp,
  BookOpen,
  UserCog,
  CalendarDays,
} from 'lucide-react'

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType
  label: string
  value: string | number
}) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5 flex items-center gap-4 backdrop-blur-xl shadow-lg transition-all"
      style={{
        borderColor: 'var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      <div
        className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 shadow-md"
        style={{ background: 'var(--color-primary)', color: '#fff' }}
      >
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-display font-bold leading-none">{value}</p>
        <p className="text-sm text-gray-500 mt-1 truncate">{label}</p>
      </div>
    </div>
  )
}

function QuickAction({
  icon: Icon,
  label,
  href,
}: {
  icon: React.ElementType
  label: string
  href: string
}) {
  return (
    <a
      href={href}
      className="flex flex-col items-center gap-2 rounded-xl border p-4 text-center hover:border-[var(--color-primary)] transition-all backdrop-blur-xl shadow-sm hover:shadow-md hover:-translate-y-0.5"
      style={{
        borderColor: 'var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      <div
        className="w-10 h-10 rounded-lg flex items-center justify-center"
        style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}
      >
        <Icon size={18} />
      </div>
      <span className="text-xs font-medium">{label}</span>
    </a>
  )
}

function PraisesBlock({
  praises,
  t,
}: {
  praises: { id: string; kind: string; comment: string | null; created_at: string; senderName: string }[]
  t: TFn
}) {
  if (praises.length === 0) return null
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">{t('dash.recent_praises')}</h2>
        <a href="/praises" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
          {t('dash.all_praises')}
        </a>
      </div>
      <div className="flex flex-col gap-3">
        {praises.map((p, i) => (
          <PraiseCard
            key={p.id}
            kind={p.kind}
            comment={p.comment}
            createdAt={p.created_at}
            senderName={p.senderName}
            index={i}
          />
        ))}
      </div>
    </div>
  )
}

type PraiseRow = { id: string; kind: string; comment: string | null; created_at: string; profiles: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null }

export default async function DashboardPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const firstName =
    profile.full_name?.split(' ')[0] || profile.email?.split('@')[0] || t('dash.colleague')

  // ===== СТУДЕНТ =====
  if (profile.role === 'guard') redirect('/guard/keys')
  if (profile.role === 'library') redirect('/library')
  if (profile.role === 'director' || profile.role === 'deputy' || profile.role === 'educator') redirect('/director')
  if (profile.role === 'registrar') redirect('/admin/invites')
  if (profile.role === 'canteen') redirect('/canteen/orders')
  if (profile.role === 'smm') redirect('/events?tab=news')
  if (profile.role === 'nurse') redirect('/nurse/calls')
  if (profile.role === 'psychologist') redirect('/psych')
  if (profile.role === 'social_ped') redirect('/social')
  if (profile.role === 'student') {
    const [{ data: grades }, insights, { data: praiseRows }] = await Promise.all([
      supabase
        .from('grades')
        .select('*, subjects(name)')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false }),
      studentInsights(supabase, user.id, lang),
      supabase
        .from('praises')
        .select('id, kind, comment, created_at, profiles!praises_sender_id_fkey(full_name, email)')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false })
        .limit(3),
    ])

    const avg = grades?.length
      ? Math.round(grades.reduce((sum, g) => sum + Number(g.value), 0) / grades.length)
      : null

    const praises = (praiseRows ?? []).map((p) => {
      const sender = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
      return { id: p.id, kind: p.kind, comment: p.comment, created_at: p.created_at, senderName: sender?.full_name || sender?.email || '—' }
    })

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <div className="robot-stage relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle={t('dash.student_sub')} />

          <InsightList insights={insights} title={t('dash.attention')} />

          <PraisesBlock praises={praises} t={t} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={GraduationCap} label={t('dash.total_grades')} value={grades?.length || 0} />
            <StatCard icon={TrendingUp} label={t('profile.avg')} value={avg ?? '—'} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium">{t('dash.recent_grades')}</h2>
              <a href="/grades" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                {t('dash.all_grades')}
              </a>
            </div>
            <div className="rounded-xl border overflow-hidden backdrop-blur-xl shadow-lg" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              {grades?.slice(0, 5).map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between px-4 py-3 border-b last:border-0"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="text-sm">{g.subjects?.name}</span>
                  <GradeBadge value={Number(g.value)} size="sm" />
                </div>
              ))}
              {(!grades || grades.length === 0) && (
                <p className="px-4 py-6 text-center text-gray-400 text-sm">{t('dash.no_grades')}</p>
              )}
            </div>
          </div>
          <PortalRobot mode="hide" ai={canUseAi(profile.role)} />
        </div>
        <CollegeFooter />
      </AppShell>
    )
  }

  // ===== РОДИТЕЛЬ =====
  if (profile.role === 'parent') {
    const { data: child } = await supabase
      .from('profiles')
      .select('*, groups!profiles_group_id_fkey(name)')
      .eq('id', profile.child_id)
      .maybeSingle()

    const [{ data: grades }, insights, praiseRes] = await Promise.all([
      supabase
        .from('grades')
        .select('*, subjects(name)')
        .eq('student_id', profile.child_id)
        .order('created_at', { ascending: false }),
      profile.child_id ? studentInsights(supabase, profile.child_id, lang) : Promise.resolve([]),
      profile.child_id
        ? supabase
            .from('praises')
            .select('id, kind, comment, created_at, profiles!praises_sender_id_fkey(full_name, email)')
            .eq('student_id', profile.child_id)
            .order('created_at', { ascending: false })
            .limit(3)
        : Promise.resolve({ data: [] as PraiseRow[] }),
    ])

    const avg = grades?.length
      ? Math.round(grades.reduce((sum, g) => sum + Number(g.value), 0) / grades.length)
      : null

    const childName = child?.full_name || child?.email || t('dash.your_child')

    const praises = ((praiseRes.data ?? []) as unknown as PraiseRow[]).map((p) => {
      const sender = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
      return { id: p.id, kind: p.kind, comment: p.comment, created_at: p.created_at, senderName: sender?.full_name || sender?.email || '—' }
    })

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <div className="robot-stage relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle={t('dash.parent_sub', { child: childName }) + (child?.groups?.name ? t('dash.group_suffix', { g: child.groups.name }) : '')} />

          <InsightList insights={insights} title={t('dash.attention_child', { name: childName })} />

          <PraisesBlock praises={praises} t={t} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={GraduationCap} label={t('dash.total_grades')} value={grades?.length || 0} />
            <StatCard icon={TrendingUp} label={t('profile.avg')} value={avg ?? '—'} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium">{t('dash.recent_grades')}</h2>
              <a href="/grades" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                {t('dash.all_grades')}
              </a>
            </div>
            <div className="rounded-xl border overflow-hidden backdrop-blur-xl shadow-lg" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              {grades?.slice(0, 5).map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between px-4 py-3 border-b last:border-0"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="text-sm">{g.subjects?.name}</span>
                  <GradeBadge value={Number(g.value)} size="sm" />
                </div>
              ))}
              {(!grades || grades.length === 0) && (
                <p className="px-4 py-6 text-center text-gray-400 text-sm">{t('dash.no_grades')}</p>
              )}
            </div>
          </div>

          <a
            href="/schedule"
            className="inline-flex items-center gap-2 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-md transition-all hover:opacity-90"
            style={{ background: 'var(--color-primary)' }}
          >
            <CalendarDays size={16} />
            {t('dash.see_schedule')}
          </a>
          <PortalRobot mode="hide" ai={canUseAi(profile.role)} />
        </div>
        <CollegeFooter />
      </AppShell>
    )
  }

  // ===== ПРЕПОДАВАТЕЛЬ =====
  if (profile.role === 'teacher') {
    const [{ data: assignments }, { data: grades }, insights] = await Promise.all([
      supabase
        .from('teacher_subjects')
        .select('*, subjects(name), groups(name)')
        .eq('teacher_id', user.id),
      supabase
        .from('grades')
        .select('*, subjects(name), profiles!grades_student_id_fkey(full_name)')
        .eq('teacher_id', user.id)
        .order('created_at', { ascending: false }),
      teacherInsights(supabase, user.id, lang),
    ])

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <div className="robot-stage relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle={t('dash.teacher_sub')} />

          <InsightList insights={insights} title={t('dash.attention')} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={Users} label={t('dash.groups_subjects')} value={assignments?.length || 0} />
            <StatCard icon={GraduationCap} label={t('dash.grades_given')} value={grades?.length || 0} />
          </div>

          <div>
            <h2 className="font-medium mb-3">{t('dash.assignments')}</h2>
            <div className="rounded-xl border overflow-hidden backdrop-blur-xl shadow-lg" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              {assignments?.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between px-4 py-3 border-b last:border-0"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="text-sm">{a.subjects?.name}</span>
                  <span className="text-sm text-gray-500">{a.groups?.name}</span>
                </div>
              ))}
            </div>
          </div>

          <a
            href="/grades"
            className="inline-flex items-center gap-2 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-md transition-all hover:opacity-90"
            style={{ background: 'var(--color-primary)' }}
          >
            <GraduationCap size={16} />
            {t('dash.open_journal')}
          </a>
          <PortalRobot mode="hide" ai={canUseAi(profile.role)} />
        </div>
        <CollegeFooter />
      </AppShell>
    )
  }

  // ===== АДМИН =====
  const [{ count: studentsCount }, { count: teachersCount }, { count: activeInvites }] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'teacher'),
    supabase.from('invite_codes').select('*', { count: 'exact', head: true }).is('used_by', null),
  ])

  const { data: recentInvites } = await supabase
    .from('invite_codes')
    .select('*, groups(name)')
    .order('created_at', { ascending: false })
    .limit(5)

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="robot-stage relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
        <DashboardHero name={firstName} subtitle={t('dash.admin_sub')} />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard icon={GraduationCap} label={t('dash.students')} value={studentsCount || 0} />
          <StatCard icon={Users} label={t('dash.teachers')} value={teachersCount || 0} />
          <StatCard icon={KeyRound} label={t('dash.active_codes')} value={activeInvites || 0} />
        </div>

        <div>
          <h2 className="font-medium mb-3">{t('dash.quick')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <QuickAction icon={Users} label={t('dash.groups')} href="/admin/groups" />
            <QuickAction icon={BookOpen} label={t('dash.subjects')} href="/admin/subjects" />
            <QuickAction icon={KeyRound} label={t('dash.codes')} href="/admin/invites" />
            <QuickAction icon={UserCog} label={t('dash.assign')} href="/admin/teachers" />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-medium">{t('dash.recent_codes')}</h2>
            <a href="/admin/invites" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
              {t('dash.all_codes')}
            </a>
          </div>
          <div className="rounded-xl border overflow-hidden backdrop-blur-xl shadow-lg" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
            {recentInvites?.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between px-4 py-3 border-b last:border-0"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-sm">{inv.code}</span>
                  <span className="text-xs text-gray-400 truncate">
                    {inv.role}{inv.groups?.name ? ` · ${inv.groups.name}` : ''}
                  </span>
                </div>
                {inv.used_by ? (
                  <span className="text-xs text-gray-400 shrink-0">{t('dash.used')}</span>
                ) : (
                  <span className="text-xs shrink-0" style={{ color: '#16803D' }}>{t('dash.active')}</span>
                )}
              </div>
            ))}
            {(!recentInvites || recentInvites.length === 0) && (
              <p className="px-4 py-6 text-center text-gray-400 text-sm">{t('dash.no_codes')}</p>
            )}
          </div>
        </div>
        <PortalRobot mode="hide" ai={canUseAi(profile.role)} />
        </div>
      <CollegeFooter />
    </AppShell>
  )
}
