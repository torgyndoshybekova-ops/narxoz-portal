import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CourseworkDetail from './CourseworkDetail'
import { CW_JOIN, flatWork, type CwFile, type CwRole, type CwStage } from '@/lib/coursework'

export default async function CourseworkItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  const [{ data: w }, { data: stages }, { data: files }, { data: role }] = await Promise.all([
    supabase.from('course_works').select(CW_JOIN).eq('id', id).maybeSingle(),
    supabase.from('course_work_stages').select('id, work_id, title, due_date, sort, done, done_at').eq('work_id', id).order('sort'),
    supabase.from('course_work_files').select('id, work_id, path, name, size, uploaded_by, created_at').eq('work_id', id).order('created_at', { ascending: false }),
    supabase.rpc('cw_role', { p_work: id }),
  ])
  if (!w || !role) notFound()
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CourseworkDetail me={user.id} role={role as CwRole} work={flatWork(w)} stages={(stages || []) as CwStage[]} files={(files || []) as CwFile[]} />
    </AppShell>
  )
}
