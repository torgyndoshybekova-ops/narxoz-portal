import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import GradeBadge from '@/components/GradeBadge'
import ProgressChart from '@/components/ProgressChart'
import GradesGrid from '@/components/GradesGrid'
import { averageGpa, honorsStatus, HONORS_SHARE } from '@/lib/gpa'
import { Trophy, AlertTriangle, GraduationCap, BarChart3 } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES } from '@/lib/i18n/dict'

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType
  label: string
  value: React.ReactNode
}) {
  return (
    <div
      className="rounded-md border p-4 sm:p-5 flex items-center gap-4"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <div
        className="w-11 h-11 rounded-md flex items-center justify-center shrink-0"
        style={{ background: 'var(--color-primary)', color: '#fff' }}
      >
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <div className="text-2xl font-display font-bold leading-none">{value}</div>
        <p className="text-sm text-gray-500 mt-1 truncate">{label}</p>
      </div>
    </div>
  )
}

export default async function GradesPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string }>
}) {
  const { t, lang } = await getI18n()
  const { a: selectedAssignmentId } = await searchParams
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  // ===== СТУДЕНТ =====
  if (profile.role === 'student') {
    const { data: grades } = await supabase
      .from('grades')
      .select('*, subjects(name), profiles!grades_teacher_id_fkey(full_name)')
      .eq('student_id', user.id)
      .order('lesson_date', { ascending: true })

    const chartData = (grades || []).map((g) => ({
      date: new Date(g.lesson_date).toLocaleDateString(LOCALES[lang], { day: '2-digit', month: '2-digit' }),
      value: Number(g.value),
    }))

    const sortedDesc = [...(grades || [])].reverse()
    const gradeCount = grades?.length || 0
    const values = (grades || []).map((g) => Number(g.value))
    const gpa = averageGpa(values)
    // Красный диплом считается по итоговым оценкам (семестр/год). Пока их нет —
    // прогноз по среднему за каждый предмет, а не по отдельным отметкам на парах.
    const { data: finals } = await supabase
      .from('final_grades')
      .select('value')
      .eq('student_id', user.id)
      .in('period_type', ['semester', 'year'])
    const subjAvg: Record<string, number[]> = {}
    for (const g of grades || []) (subjAvg[g.subject_id] ||= []).push(Number(g.value))
    const honorsBase = finals?.length
      ? finals.map((f) => Number(f.value))
      : Object.values(subjAvg).map((v) => Math.round(v.reduce((a, b) => a + b, 0) / v.length))
    const honors = honorsStatus(honorsBase)
    const bySubject: Record<string, number[]> = {}
    const byMonth: Record<string, number[]> = {}
    for (const g of grades || []) {
      const sub = g.subjects?.name || '—'
      ;(bySubject[sub] ||= []).push(Number(g.value))
      const d = new Date(g.lesson_date)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      ;(byMonth[key] ||= []).push(Number(g.value))
    }
    const subjectRows = Object.entries(bySubject)
      .map(([name, v]) => ({ name, count: v.length, avg: Math.round(v.reduce((a, b) => a + b, 0) / v.length), gpa: averageGpa(v)! }))
      .sort((a, b) => b.gpa - a.gpa)
    const monthRows = Object.entries(byMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([key, v]) => ({
        label: new Date(`${key}-01`).toLocaleDateString(LOCALES[lang], { month: 'short' }),
        gpa: averageGpa(v)!,
      }))
    const avgScore = gradeCount
      ? Math.round((grades || []).reduce((sum, g) => sum + Number(g.value), 0) / gradeCount)
      : null

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <div className="p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('grades.1')}</h1>

          {avgScore !== null && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <MiniStat icon={GraduationCap} label={t('grades.2')} value={gpa!.toFixed(2)} />
              <MiniStat icon={BarChart3} label={t('grades.3')} value={<GradeBadge value={avgScore} />} />
              <MiniStat icon={Trophy} label={t('grades.4')} value={gradeCount} />
            </div>
          )}

          {avgScore !== null && (
            <div
              className="rounded-md border p-4 sm:p-5 space-y-3"
              style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="font-medium">{t('grades.5')}</h2>
                <span
                  className="text-xs font-medium px-2.5 py-1 rounded-full"
                  style={
                    honors.onTrack
                      ? { background: '#EAF7EF', color: '#16803D' }
                      : { background: '#FCE9E9', color: '#B91C2C' }
                  }
                >
                  {honors.onTrack ? t('grades.6') : t('grades.7')}
                </span>
              </div>
              <div>
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span>{t('grades.m_excellent', { n: honors.excellent, total: honors.total, pct: Math.round(honors.share * 100) })}</span>
                  <span>{t('grades.m_need', { pct: Math.round(HONORS_SHARE * 100) })}</span>
                </div>
                <div className="relative h-3 rounded-full overflow-hidden" style={{ background: 'var(--color-bg)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, honors.share * 100)}%`, background: honors.share >= HONORS_SHARE ? '#16803D' : 'var(--color-primary)' }}
                  />
                  <div className="absolute top-0 bottom-0 w-0.5 bg-black/60" style={{ left: `${HONORS_SHARE * 100}%` }} />
                </div>
              </div>
              <p className="text-sm text-gray-600">
                {honors.belowGood > 0
                  ? t('grades.8', { belowGood: honors.belowGood })
                  : honors.onTrack
                    ? t('grades.9')
                    : t('grades.m_more', { n: honors.needMore, pct: Math.round(HONORS_SHARE * 100) })}
              </p>
              <p className="text-xs text-gray-400">{t('grades.10')}</p>
            </div>
          )}

          {monthRows.length > 1 && (
            <div className="rounded-md border p-4 sm:p-5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              <h2 className="font-medium mb-3 text-sm text-gray-500">{t('grades.11')}</h2>
              <div className="flex items-end gap-2 sm:gap-3" style={{ height: 140 }}>
                {monthRows.map((m, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                    <span className="text-xs font-medium">{m.gpa.toFixed(2)}</span>
                    <div
                      className="w-full rounded-t"
                      style={{ height: `${Math.max(4, (m.gpa / 4) * 100)}%`, background: m.gpa >= 3.5 ? '#16803D' : m.gpa >= 2.5 ? '#B45309' : '#B91C2C', maxHeight: '80%' }}
                    />
                    <span className="text-xs text-gray-500">{m.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subjectRows.length > 0 && (
            <div className="rounded-md border overflow-hidden overflow-x-auto" style={{ borderColor: 'var(--color-border)' }}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
                    <th className="px-4 py-3 font-medium text-gray-600">{t('grades.12')}</th>
                    <th className="px-4 py-3 font-medium text-gray-600">{t('grades.13')}</th>
                    <th className="px-4 py-3 font-medium text-gray-600">{t('grades.14')}</th>
                    <th className="px-4 py-3 font-medium text-gray-600">GPA</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectRows.map((r) => (
                    <tr key={r.name} className="border-b last:border-0" style={{ borderColor: 'var(--color-border)' }}>
                      <td className="px-4 py-3">{r.name}</td>
                      <td className="px-4 py-3 text-gray-500">{r.count}</td>
                      <td className="px-4 py-3"><GradeBadge value={r.avg} size="sm" /></td>
                      <td className="px-4 py-3 font-medium">{r.gpa.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <h2 className="font-medium mb-3 text-sm text-gray-500">{t('grades.15')}</h2>
            <ProgressChart data={chartData} />
          </div>

          <div className="rounded-md border overflow-hidden overflow-x-auto" style={{ borderColor: 'var(--color-border)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
                  <th className="px-4 py-3 font-medium text-gray-600">{t('grades.16')}</th>
                  <th className="px-4 py-3 font-medium text-gray-600">{t('grades.12')}</th>
                  <th className="px-4 py-3 font-medium text-gray-600">{t('grades.17')}</th>
                  <th className="px-4 py-3 font-medium text-gray-600">{t('grades.18')}</th>
                </tr>
              </thead>
              <tbody>
                {sortedDesc.map((g) => (
                  <tr key={g.id} className="border-b last:border-0" style={{ borderColor: 'var(--color-border)' }}>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      {new Date(g.lesson_date).toLocaleDateString(LOCALES[lang], { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3">{g.subjects?.name}</td>
                    <td className="px-4 py-3"><GradeBadge value={Number(g.value)} /></td>
                    <td className="px-4 py-3 text-gray-600">{g.profiles?.full_name}</td>
                  </tr>
                ))}
                {sortedDesc.length === 0 && (
                  <tr><td className="px-4 py-6 text-gray-400 text-center" colSpan={4}>{t('grades.19')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </AppShell>
    )
  }

  // ===== ПРЕПОДАВАТЕЛЬ: журнал группы (сетка) =====
  if (profile.role === 'teacher') {
    const { data: myAssignments } = await supabase
      .from('teacher_subjects')
      .select('*, subjects(name), groups(name)')
      .eq('teacher_id', user.id)

    if (!myAssignments || myAssignments.length === 0) {
      return (
        <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
          <div className="p-5 sm:p-8 max-w-xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold mb-4">{t('grades.20')}</h1>
            <p className="text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-sm">
              {t('grades.21')}
            </p>
          </div>
        </AppShell>
      )
    }

    const activeAssignment = myAssignments.find((a) => a.id === selectedAssignmentId) || myAssignments[0]

    const { data: students } = await supabase
      .from('profiles')
      .select('*')
      .eq('group_id', activeAssignment.group_id)
      .eq('role', 'student')
      .order('full_name')

    const { data: grades } = await supabase
      .from('grades')
      .select('*')
      .eq('teacher_id', user.id)
      .eq('subject_id', activeAssignment.subject_id)
      .eq('group_id', activeAssignment.group_id)
      .order('lesson_date', { ascending: true })

    const groupAvg = grades?.length
      ? Math.round(grades.reduce((sum, g) => sum + Number(g.value), 0) / grades.length)
      : null

    return (
      <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
        <div className="p-5 sm:p-8 max-w-5xl space-y-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('grades.20')}</h1>
              <p className="text-gray-500 mt-1 text-sm">{t('grades.22')}</p>
            </div>
            {groupAvg !== null && (
              <div className="text-right">
                <p className="text-xs text-gray-500">{t('grades.23')}</p>
                <GradeBadge value={groupAvg} />
              </div>
            )}
          </div>

          {myAssignments.length > 1 && (
            <div className="flex gap-2 flex-wrap">
              {myAssignments.map((a) => (
                <a
                  key={a.id}
                  href={`/grades?a=${a.id}`}
                  className="px-3 py-1.5 rounded-full text-sm font-medium"
                  style={
                    a.id === activeAssignment.id
                      ? { background: 'var(--color-primary)', color: '#fff' }
                      : { background: 'var(--color-surface)', border: '1px solid var(--color-border)', color: '#4B4A47' }
                  }
                >
                  {a.subjects?.name} — {a.groups?.name}
                </a>
              ))}
            </div>
          )}

          {myAssignments.length === 1 && (
            <p className="text-sm text-gray-500">
              {t('grades.m_group', { subject: activeAssignment.subjects?.name ?? '', group: activeAssignment.groups?.name ?? '' })}
            </p>
          )}

          <GradesGrid
            key={activeAssignment.id}
            students={students || []}
            initialGrades={grades || []}
            subjectId={activeAssignment.subject_id}
            groupId={activeAssignment.group_id}
          />
        </div>
      </AppShell>
    )
  }

  // ===== АДМИН: статистика по колледжу =====
  const { data: allGrades } = await supabase
    .from('grades')
    .select('value, group_id, groups(name)')

  const byGroup: Record<string, { name: string; total: number; count: number }> = {}
  for (const g of allGrades || []) {
    const gid = g.group_id as string
    const groupObj = Array.isArray(g.groups) ? g.groups[0] : g.groups;
    if (!byGroup[gid]) byGroup[gid] = { name: (groupObj as { name?: string } | null)?.name || '—', total: 0, count: 0 }
    byGroup[gid].total += Number(g.value)
    byGroup[gid].count += 1
  }

  const groupStats = Object.values(byGroup)
    .map((s) => ({ name: s.name, count: s.count, avg: Math.round(s.total / s.count) }))
    .sort((a, b) => b.avg - a.avg)

  const overallCount = allGrades?.length || 0
  const overallAvg = overallCount
    ? Math.round((allGrades || []).reduce((sum, g) => sum + Number(g.value), 0) / overallCount)
    : null

  const topGroup = groupStats[0]
  const laggingGroup = groupStats.length > 1 ? groupStats[groupStats.length - 1] : null

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('grades.24')}</h1>
          <p className="text-gray-500 mt-1 text-sm">{t('grades.25')}</p>
        </div>

        {overallCount === 0 ? (
          <p className="text-gray-400 text-sm py-6 text-center rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
            {t('grades.26')}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MiniStat icon={BarChart3} label={t('grades.4')} value={overallCount} />
              <MiniStat icon={GraduationCap} label={t('grades.27')} value={<GradeBadge value={overallAvg!} />} />
            </div>

            {(topGroup || laggingGroup) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {topGroup && (
                  <div
                    className="rounded-md border p-4 flex items-center gap-3"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0" style={{ background: '#EAF7EF', color: '#16803D' }}>
                      <Trophy size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-gray-500">{t('grades.28')}</p>
                      <p className="font-medium text-sm truncate">{topGroup.name}</p>
                    </div>
                    <div className="ml-auto"><GradeBadge value={topGroup.avg} size="sm" /></div>
                  </div>
                )}
                {laggingGroup && (
                  <div
                    className="rounded-md border p-4 flex items-center gap-3"
                    style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
                  >
                    <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0" style={{ background: '#FCE9E9', color: '#B91C2C' }}>
                      <AlertTriangle size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-gray-500">{t('grades.29')}</p>
                      <p className="font-medium text-sm truncate">{laggingGroup.name}</p>
                    </div>
                    <div className="ml-auto"><GradeBadge value={laggingGroup.avg} size="sm" /></div>
                  </div>
                )}
              </div>
            )}

            <div>
              <h2 className="font-medium mb-3 text-sm text-gray-500">{t('grades.30')}</h2>
              <div className="rounded-md border overflow-hidden" style={{ borderColor: 'var(--color-border)' }}>
                {groupStats.map((g) => (
                  <div
                    key={g.name}
                    className="flex items-center justify-between px-4 py-3 border-b last:border-0"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{g.name}</p>
                      <p className="text-xs text-gray-400">{g.count} {g.count === 1 ? t('grades.31') : t('grades.32')}</p>
                    </div>
                    <GradeBadge value={g.avg} size="sm" />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
