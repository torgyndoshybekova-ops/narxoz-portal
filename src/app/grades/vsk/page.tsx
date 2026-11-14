import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import TeacherVsk from './TeacherVsk'
import StudentVsk, { type SubjectVsk } from './StudentVsk'
import { ASM_COLS, currentTerm, semesterWeek, type Assessment, type ReportRow, type Score, type GradingSettings } from '@/lib/vsk'
import { almatyNow } from '@/lib/almatyTime'
import { getI18n } from '@/lib/i18n/server'
import { CalendarClock } from 'lucide-react'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

// ВСК: преподаватель ведёт ведомость (СРС, СРОС, контрольные, экзамен, итог); студент и родитель видят свои баллы.
export default async function VskPage({ searchParams }: { searchParams: Promise<{ ts?: string; sem?: string; y?: string }> }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url, group_id, child_id').eq('id', user.id).single()
  if (!profile) redirect('/login')
  const term = currentTerm()
  const year = Number(sp.y) || term.year
  const sem = (sp.sem === '1' || sp.sem === '2' ? Number(sp.sem) : term.sem) as 1 | 2
  const { data: settingsRow } = await supabase.from('grading_settings').select('w_current, w_srs, w_sros, w_vsk, w_admission, w_exam, pass_min').eq('id', 1).maybeSingle()
  // строки настроек может не быть (новая база) — берём значения по умолчанию из миграции
  const settings: GradingSettings = settingsRow ?? { w_current: 30, w_srs: 20, w_sros: 20, w_vsk: 30, w_admission: 60, w_exam: 40, pass_min: 50 }
  // какая сейчас неделя семестра и какой идёт ВСК (только для текущего семестра)
  const { t } = await getI18n()
  const wk = year === term.year && sem === term.sem ? semesterWeek(year, sem, almatyNow().dateISO) : null
  const ctrlWeek = wk !== null && (wk === 7 || wk === 8 || wk === 14 || wk === 15)
  const banner = wk !== null && wk >= 1 && (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-8">
      <p className="inline-flex flex-wrap items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold" style={ctrlWeek ? { background: '#C41230', color: '#fff' } : { background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
        <CalendarClock size={14} />
        {wk > 15 ? t('vs.week_session', { n: wk }) : t('vs.week_now', { n: wk, v: wk <= 8 ? 1 : 2 })}
        {wk <= 15 && <span className="font-normal opacity-90">· {ctrlWeek ? t('vs.week_ctrl_now') : t(wk <= 8 ? 'vs.week_ctrl1' : 'vs.week_ctrl2')}</span>}
      </p>
    </div>
  )
  const shell = (children: React.ReactNode) => (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>{banner}{children}</AppShell>
  )

  // ---------- преподаватель и учебная часть ----------
  if (['teacher', 'deputy', 'admin'].includes(profile.role)) {
    let q = supabase.from('teacher_subjects').select('subject_id, group_id, subjects(name, has_exam), groups(name)')
    if (profile.role === 'teacher') q = q.eq('teacher_id', user.id)
    const { data: tsRaw } = await q
    const list = ((tsRaw || []) as unknown as { subject_id: string; group_id: string; subjects: One<{ name: string; has_exam: boolean }>; groups: One<{ name: string }> }[])
      .map((r) => ({ key: `${r.subject_id}:${r.group_id}`, subject_id: r.subject_id, group_id: r.group_id, subject: one(r.subjects)?.name ?? '?', has_exam: one(r.subjects)?.has_exam ?? true, group: one(r.groups)?.name ?? '?' }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.subject.localeCompare(b.subject))
    const cur = list.find((x) => x.key === sp.ts) ?? list[0]
    if (!cur) return shell(<TeacherVsk options={[]} current={null} year={year} sem={sem} assessments={[]} scores={[]} report={[]} settings={settings} canSettings={profile.role !== 'teacher'} />)
    const [{ data: asm }, { data: rep }] = await Promise.all([
      supabase.from('assessments').select(ASM_COLS).eq('subject_id', cur.subject_id).eq('group_id', cur.group_id).eq('academic_year', year).eq('semester', sem).order('vsk').order('kind').order('created_at'),
      supabase.rpc('vsk_report', { p_subject: cur.subject_id, p_group: cur.group_id, p_year: year, p_sem: sem }),
    ])
    const ids = (asm || []).map((a) => a.id)
    const { data: sc } = ids.length ? await supabase.from('assessment_scores').select('assessment_id, student_id, value, team, comment').in('assessment_id', ids) : { data: [] }
    return shell(
      <TeacherVsk options={list} current={cur} year={year} sem={sem} assessments={(asm || []) as Assessment[]} scores={(sc || []) as Score[]}
        report={(rep || []) as ReportRow[]} settings={settings} canSettings={profile.role !== 'teacher'} />,
    )
  }

  // ---------- студент или родитель ----------
  const studentId = profile.role === 'parent' ? profile.child_id : profile.role === 'student' ? user.id : null
  if (!studentId) redirect('/dashboard')
  const { data: st } = await supabase.from('profiles').select('group_id, full_name').eq('id', studentId).maybeSingle()
  const groupId = st?.group_id
  let subjects: SubjectVsk[] = []
  if (groupId) {
    const [{ data: tsRaw }, { data: asm }] = await Promise.all([
      supabase.from('teacher_subjects').select('subject_id, subjects(name, has_exam), profiles!teacher_subjects_teacher_id_fkey(full_name)').eq('group_id', groupId),
      supabase.from('assessments').select(ASM_COLS).eq('group_id', groupId).eq('academic_year', year).eq('semester', sem).order('due_date', { nullsFirst: false }),
    ])
    const ids = (asm || []).map((a) => a.id)
    const { data: sc } = ids.length ? await supabase.from('assessment_scores').select('assessment_id, student_id, value, team, comment').eq('student_id', studentId).in('assessment_id', ids) : { data: [] }
    const rows = (tsRaw || []) as unknown as { subject_id: string; subjects: One<{ name: string; has_exam: boolean }>; profiles: One<{ full_name: string | null }> }[]
    const reps = await Promise.all(rows.map((r) => supabase.rpc('vsk_report', { p_subject: r.subject_id, p_group: groupId, p_year: year, p_sem: sem })))
    subjects = rows.map((r, i) => ({
      subject_id: r.subject_id,
      subject: one(r.subjects)?.name ?? '?',
      teacher: one(r.profiles)?.full_name ?? null,
      row: ((reps[i].data || []) as ReportRow[]).find((x) => x.student_id === studentId) ?? null,
      works: ((asm || []) as Assessment[]).filter((a) => a.subject_id === r.subject_id).map((a) => ({ ...a, score: ((sc || []) as Score[]).find((s) => s.assessment_id === a.id) ?? null })),
    })).sort((a, b) => a.subject.localeCompare(b.subject))
  }
  return shell(<StudentVsk subjects={subjects} year={year} sem={sem} settings={settings} childName={profile.role === 'parent' ? st?.full_name ?? null : null} />)
}
