import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CourseworkList from './CourseworkList'
import { CW_JOIN, flatWork } from '@/lib/coursework'
import { currentTerm } from '@/lib/vsk'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

// Курсовые: студент предлагает тему, руководитель утверждает и ведёт, учебная часть видит все.
export default async function CourseworkPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url, group_id').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['student', 'teacher', 'parent', 'deputy', 'admin'].includes(profile.role)) redirect('/dashboard')
  const { data: rows } = await supabase.from('course_works').select(CW_JOIN).order('updated_at', { ascending: false }).limit(300)
  const works = (rows || []).map(flatWork)
  // для студента — предметы группы и их преподаватели (они же руководители)
  let options: { subject_id: string; subject: string; teacher_id: string; teacher: string }[] = []
  if (profile.role === 'student' && profile.group_id) {
    const { data: ts } = await supabase.from('teacher_subjects').select('subject_id, teacher_id, subjects(name), profiles!teacher_subjects_teacher_id_fkey(full_name)').eq('group_id', profile.group_id)
    options = ((ts || []) as unknown as { subject_id: string; teacher_id: string; subjects: One<{ name: string }>; profiles: One<{ full_name: string | null }> }[])
      .map((r) => ({ subject_id: r.subject_id, teacher_id: r.teacher_id, subject: one(r.subjects)?.name ?? '?', teacher: one(r.profiles)?.full_name ?? '—' }))
      .sort((a, b) => a.subject.localeCompare(b.subject))
  }
  const term = currentTerm()
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CourseworkList role={profile.role} me={user.id} works={works} options={options} year={term.year} sem={term.sem} />
    </AppShell>
  )
}
