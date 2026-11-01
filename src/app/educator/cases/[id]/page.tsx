import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CaseView, { type CaseFull, type ActionRow, type Person } from './CaseView'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['educator', 'admin', 'teacher'].includes(profile.role)) redirect('/dashboard')
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  // RLS вернёт карточку, только если у пользователя есть право её видеть
  const { data: c } = await supabase
    .from('support_cases')
    .select('id, student_id, reason, status, result, created_at, closed_at, opened_by, student:profiles!support_cases_student_id_fkey(full_name, avatar_url, group_id, groups!profiles_group_id_fkey(name, homeroom_teacher_id)), opener:profiles!support_cases_opened_by_fkey(full_name)')
    .eq('id', id)
    .maybeSingle()
  if (!c) notFound()

  type Raw = {
    id: string; student_id: string; reason: string; status: 'open' | 'closed'; result: string | null; created_at: string; closed_at: string | null; opened_by: string | null
    student: One<{ full_name: string | null; avatar_url: string | null; group_id: string | null; groups: One<{ name: string; homeroom_teacher_id: string | null }> }>
    opener: One<{ full_name: string | null }>
  }
  const r = c as unknown as Raw
  const st = one(r.student)
  const grp = one(st?.groups ?? null)

  const [{ data: acts }, { data: parents }, { data: cur }, { data: checks }] = await Promise.all([
    supabase.from('support_actions').select('id, kind, note, action_date, created_at, author_id, author:profiles!support_actions_author_id_fkey(full_name)').eq('case_id', id).order('action_date', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('profiles').select('id, full_name').eq('role', 'parent').eq('child_id', r.student_id),
    grp?.homeroom_teacher_id ? supabase.from('profiles').select('id, full_name').eq('id', grp.homeroom_teacher_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('event_checkins').select('event_id', { count: 'exact', head: false }).eq('user_id', r.student_id),
  ])

  const full: CaseFull = {
    id: r.id, student_id: r.student_id, reason: r.reason, status: r.status, result: r.result, created_at: r.created_at, closed_at: r.closed_at,
    student: st?.full_name || '—', avatar: st?.avatar_url ?? null, group: grp?.name ?? null, opener: one(r.opener)?.full_name ?? null,
    events: (checks || []).length,
  }
  const actions: ActionRow[] = ((acts || []) as unknown as { id: string; kind: string; note: string; action_date: string; created_at: string; author_id: string | null; author: One<{ full_name: string | null }> }[]).map((a) => ({
    id: a.id, kind: a.kind, note: a.note, date: a.action_date, author: one(a.author)?.full_name ?? null, mine: a.author_id === user.id,
  }))
  const people: Person[] = [
    { id: r.student_id, name: full.student, kind: 'student' },
    ...((parents || []) as { id: string; full_name: string | null }[]).map((p) => ({ id: p.id, name: p.full_name || '—', kind: 'parent' as const })),
    ...(cur && (cur as { id: string }).id !== user.id ? [{ id: (cur as { id: string }).id, name: (cur as { full_name: string | null }).full_name || '—', kind: 'curator' as const }] : []),
  ]

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CaseView data={full} actions={actions} people={people} canDelete={profile.role !== 'teacher'} />
    </AppShell>
  )
}
