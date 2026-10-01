import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import DashboardHero from '@/components/DashboardHero'
import GradeBadge from '@/components/GradeBadge'
import InsightList from '@/components/InsightList'
import PraiseCard from '@/components/PraiseCard'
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

function BackgroundX() {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none flex items-center justify-center p-4"
      style={{ perspective: '1000px' }}
    >
      <style>{`
        /* Фоновый объемный свет */
        .ambient-glow {
          position: absolute;
          top: 30%;
          left: 50%;
          transform: translate(-50%, -30%);
          width: 80vw;
          height: 80vw;
          max-width: 600px;
          max-height: 600px;
          background: radial-gradient(circle, var(--color-primary) 0%, transparent 70%);
          opacity: 0.12;
          filter: blur(90px);
          pointer-events: none;
        }

        /* 3D траектории: перемещение по осям X, Y, Z + вращение + размытие глубины */
        @keyframes floatDepth1 {
          0%, 100% {
            transform: translate3d(0, 0, -150px) rotateX(20deg) rotateY(-25deg) rotateZ(0deg) scale(0.85);
            opacity: 0.08;
            filter: blur(5px);
          }
          50% {
            transform: translate3d(50px, -70px, 120px) rotateX(-20deg) rotateY(30deg) rotateZ(35deg) scale(1.15);
            opacity: 0.28;
            filter: blur(0px);
          }
        }

        @keyframes floatDepth2 {
          0%, 100% {
            transform: translate3d(0, 0, 100px) rotateX(-15deg) rotateY(20deg) rotateZ(0deg) scale(1.1);
            opacity: 0.25;
            filter: blur(0px);
          }
          50% {
            transform: translate3d(-70px, 60px, -180px) rotateX(25deg) rotateY(-35deg) rotateZ(-25deg) scale(0.8);
            opacity: 0.06;
            filter: blur(6px);
          }
        }

        @keyframes floatDepth3 {
          0%, 100% {
            transform: translate3d(0, 0, -80px) rotateX(10deg) rotateY(15deg) rotateZ(0deg) scale(0.9);
            opacity: 0.10;
            filter: blur(3px);
          }
          50% {
            transform: translate3d(80px, 80px, 80px) rotateX(-30deg) rotateY(-20deg) rotateZ(50deg) scale(1.2);
            opacity: 0.30;
            filter: blur(0px);
          }
        }

        .soldier-3d {
          will-change: transform, opacity, filter;
          font-family: system-ui, -apple-system, sans-serif;
          font-weight: 900;
          transform-style: preserve-3d;
          color: var(--color-primary);
          text-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
        }

        .anim-depth-1 { animation: floatDepth1 18s ease-in-out infinite; }
        .anim-depth-2 { animation: floatDepth2 22s ease-in-out infinite; }
        .anim-depth-3 { animation: floatDepth3 20s ease-in-out infinite; }
      `}</style>

      {/* Мягкое неоновое пятно света */}
      <div className="ambient-glow" />

      {/* 3D Сетка с разной глубиной погружения */}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-8 sm:gap-20 md:gap-28 max-w-6xl w-full justify-items-center items-center">
        {/* Ряд 1 */}
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-1">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-2">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-3">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-1 hidden sm:block">X</div>

        {/* Ряд 2 */}
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-3">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-1">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-2">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-3 hidden sm:block">X</div>

        {/* Ряд 3 */}
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-2">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-3">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-1">X</div>
        <div className="soldier-3d text-6xl sm:text-8xl md:text-9xl anim-depth-2 hidden sm:block">X</div>
      </div>
    </div>
  )
}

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
}: {
  praises: { id: string; kind: string; comment: string | null; created_at: string; senderName: string }[]
}) {
  if (praises.length === 0) return null
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">Последние похвалы</h2>
        <a href="/praises" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
          Все похвалы →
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

export default async function DashboardPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const firstName =
    profile.full_name?.split(' ')[0] || profile.email?.split('@')[0] || 'коллега'

  // ===== СТУДЕНТ =====
  if (profile.role === 'guard') redirect('/guard/keys')
  if (profile.role === 'library') redirect('/library')
  if (profile.role === 'student') {
    const [{ data: grades }, insights, { data: praiseRows }] = await Promise.all([
      supabase
        .from('grades')
        .select('*, subjects(name)')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false }),
      studentInsights(supabase, user.id),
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
        <BackgroundX />
        <div className="relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle="Вот как обстоят дела с учёбой." />

          <InsightList insights={insights} title="Требует внимания" />

          <PraisesBlock praises={praises} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={GraduationCap} label="Всего оценок" value={grades?.length || 0} />
            <StatCard icon={TrendingUp} label="Средний балл" value={avg ?? '—'} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium">Последние оценки</h2>
              <a href="/grades" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                Все оценки →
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
                <p className="px-4 py-6 text-center text-gray-400 text-sm">Пока нет оценок</p>
              )}
            </div>
          </div>
        </div>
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
      profile.child_id ? studentInsights(supabase, profile.child_id) : Promise.resolve([]),
      profile.child_id
        ? supabase
            .from('praises')
            .select('id, kind, comment, created_at, profiles!praises_sender_id_fkey(full_name, email)')
            .eq('student_id', profile.child_id)
            .order('created_at', { ascending: false })
            .limit(3)
        : Promise.resolve({ data: [] as any[] }),
    ])

    const avg = grades?.length
      ? Math.round(grades.reduce((sum, g) => sum + Number(g.value), 0) / grades.length)
      : null

    const childName = child?.full_name || child?.email || 'ваш ребёнок'

    const praises = ((praiseRes.data ?? []) as any[]).map((p) => {
      const sender = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles
      return { id: p.id, kind: p.kind, comment: p.comment, created_at: p.created_at, senderName: sender?.full_name || sender?.email || '—' }
    })

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <BackgroundX />
        <div className="relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle={`Сводка по учёбе: ${childName}${child?.groups?.name ? ` · группа ${child.groups.name}` : ''}`} />

          <InsightList insights={insights} title={`Требует внимания: ${childName}`} />

          <PraisesBlock praises={praises} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={GraduationCap} label="Всего оценок" value={grades?.length || 0} />
            <StatCard icon={TrendingUp} label="Средний балл" value={avg ?? '—'} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium">Последние оценки</h2>
              <a href="/grades" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                Все оценки →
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
                <p className="px-4 py-6 text-center text-gray-400 text-sm">Пока нет оценок</p>
              )}
            </div>
          </div>

          <a
            href="/schedule"
            className="inline-flex items-center gap-2 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-md transition-all hover:opacity-90"
            style={{ background: 'var(--color-primary)' }}
          >
            <CalendarDays size={16} />
            Посмотреть расписание
          </a>
        </div>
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
      teacherInsights(supabase, user.id),
    ])

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <BackgroundX />
        <div className="relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <DashboardHero name={firstName} subtitle="Вот сводка по вашим группам." />

          <InsightList insights={insights} title="Требует внимания" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard icon={Users} label="Групп / предметов" value={assignments?.length || 0} />
            <StatCard icon={GraduationCap} label="Оценок выставлено" value={grades?.length || 0} />
          </div>

          <div>
            <h2 className="font-medium mb-3">Ваши назначения</h2>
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
            Открыть журнал
          </a>
        </div>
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
      <BackgroundX />
      <div className="relative z-10 p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
        <DashboardHero name={firstName} subtitle="Общая сводка по порталу." />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard icon={GraduationCap} label="Студентов" value={studentsCount || 0} />
          <StatCard icon={Users} label="Преподавателей" value={teachersCount || 0} />
          <StatCard icon={KeyRound} label="Активных кодов" value={activeInvites || 0} />
        </div>

        <div>
          <h2 className="font-medium mb-3">Быстрые действия</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <QuickAction icon={Users} label="Группы" href="/admin/groups" />
            <QuickAction icon={BookOpen} label="Предметы" href="/admin/subjects" />
            <QuickAction icon={KeyRound} label="Коды" href="/admin/invites" />
            <QuickAction icon={UserCog} label="Назначения" href="/admin/teachers" />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-medium">Последние коды приглашений</h2>
            <a href="/admin/invites" className="text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
              Все коды →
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
                  <span className="text-xs text-gray-400 shrink-0">использован</span>
                ) : (
                  <span className="text-xs shrink-0" style={{ color: '#16803D' }}>активен</span>
                )}
              </div>
            ))}
            {(!recentInvites || recentInvites.length === 0) && (
              <p className="px-4 py-6 text-center text-gray-400 text-sm">Пока нет кодов приглашений</p>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}
