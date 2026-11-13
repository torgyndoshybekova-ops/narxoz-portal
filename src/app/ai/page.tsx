import { redirect } from 'next/navigation'
import { canUseAi } from '@/lib/aiRoles'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AiChat from './AiChat'
import { aiConfigured } from '@/lib/ai'
import { LESSON_SUMMARY_COLS, toSummary, type Assignment, type LessonSummary } from '@/lib/aiLessons'

type One<T> = T | T[] | null
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

export type StudentResult = { id: string; name: string; lesson: LessonSummary | null; mistakes: string[] }
export type AiPageData = {
  assignments: (Assignment & { mine: LessonSummary | null })[]
  history: LessonSummary[]
  teach: { group_id: string; group_name: string; subjects: string[] }[]
  results: Record<string, StudentResult[]>
  childName: string | null
}

type ARow = { id: string; teacher_id: string; group_id: string; subject: string; topic: string; note: string | null; due_at: string | null; created_at: string; groups: One<{ name: string }>; profiles: One<{ full_name: string | null }> }
const A_COLS = 'id, teacher_id, group_id, subject, topic, note, due_at, created_at, groups(name), profiles!ai_assignments_teacher_id_fkey(full_name)'
const toAssignment = (r: ARow): Assignment => ({
  id: r.id, teacher_id: r.teacher_id, group_id: r.group_id, subject: r.subject, topic: r.topic, note: r.note, due_at: r.due_at, created_at: r.created_at,
  group_name: first(r.groups)?.name ?? '—', teacher_name: first(r.profiles)?.full_name ?? '—',
})

export default async function AiPage({ searchParams }: { searchParams: Promise<{ a?: string; tab?: string }> }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url, group_id, child_id').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!canUseAi(profile.role)) redirect('/dashboard')

  const data: AiPageData = { assignments: [], history: [], teach: [], results: {}, childName: null }
  const learnerId = profile.role === 'parent' ? profile.child_id : profile.role === 'student' ? user.id : null

  // ----- студент или родитель: задания группы и история уроков -----
  if (learnerId) {
    let groupId = profile.group_id as string | null
    if (profile.role === 'parent') {
      const { data: ch } = await supabase.from('profiles').select('full_name, group_id').eq('id', learnerId).maybeSingle()
      groupId = ch?.group_id ?? null
      data.childName = ch?.full_name ?? null
    }
    const [{ data: as }, { data: ls }] = await Promise.all([
      groupId ? supabase.from('ai_assignments').select(A_COLS).eq('group_id', groupId).order('created_at', { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
      supabase.from('ai_lessons').select(LESSON_SUMMARY_COLS).eq('user_id', learnerId).order('updated_at', { ascending: false }).limit(30),
    ])
    data.history = (ls || []).map(toSummary)
    data.assignments = ((as || []) as unknown as ARow[]).map((r) => ({ ...toAssignment(r), mine: data.history.find((h) => h.assignment_id === r.id) ?? null }))
  }

  // ----- преподаватель / админ: свои группы, задания и результаты -----
  if (profile.role === 'teacher' || profile.role === 'admin') {
    const tsQuery = supabase.from('teacher_subjects').select('group_id, groups(name), subjects(name)')
    const [{ data: ts }, { data: as }, { data: ls }] = await Promise.all([
      profile.role === 'admin' ? tsQuery : tsQuery.eq('teacher_id', user.id),
      (profile.role === 'admin'
        ? supabase.from('ai_assignments').select(A_COLS)
        : supabase.from('ai_assignments').select(A_COLS).eq('teacher_id', user.id)
      )
        .order('created_at', { ascending: false })
        .limit(30),
      supabase.from('ai_lessons').select(LESSON_SUMMARY_COLS).eq('user_id', user.id).order('updated_at', { ascending: false }).limit(30),
    ])
    data.history = (ls || []).map(toSummary)
    const byGroup = new Map<string, { group_id: string; group_name: string; subjects: Set<string> }>()
    for (const r of (ts || []) as unknown as { group_id: string; groups: One<{ name: string }>; subjects: One<{ name: string }> }[]) {
      const g = byGroup.get(r.group_id) ?? { group_id: r.group_id, group_name: first(r.groups)?.name ?? '—', subjects: new Set<string>() }
      const s = first(r.subjects)?.name
      if (s) g.subjects.add(s)
      byGroup.set(r.group_id, g)
    }
    data.teach = [...byGroup.values()].map((g) => ({ ...g, subjects: [...g.subjects] })).sort((a, b) => a.group_name.localeCompare(b.group_name))

    const assignments = ((as || []) as unknown as ARow[]).map(toAssignment)
    data.assignments = assignments.map((a) => ({ ...a, mine: null }))
    if (assignments.length) {
      const groupIds = [...new Set(assignments.map((a) => a.group_id))]
      const [{ data: studs }, { data: lessons }] = await Promise.all([
        supabase.from('profiles').select('id, full_name, group_id').in('group_id', groupIds).eq('role', 'student').order('full_name'),
        supabase.from('ai_lessons').select(LESSON_SUMMARY_COLS + ', user_id, mistakes').in('assignment_id', assignments.map((a) => a.id)).order('updated_at', { ascending: false }),
      ])
      type LRow = Parameters<typeof toSummary>[0] & { user_id: string; mistakes: string[] }
      for (const a of assignments) {
        data.results[a.id] = (studs || [])
          .filter((s) => s.group_id === a.group_id)
          .map((s) => {
            const l = ((lessons || []) as unknown as LRow[]).find((x) => x.assignment_id === a.id && x.user_id === s.id)
            return { id: s.id, name: s.full_name || '—', lesson: l ? toSummary(l) : null, mistakes: l?.mistakes ?? [] }
          })
      }
    }
  }

  const name = profile.full_name || ''
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <AiChat
        configured={aiConfigured()}
        userId={user.id}
        role={profile.role}
        firstName={name.split(/\s+/)[1] || name.split(/\s+/)[0] || ''}
        data={data}
        openAssignment={sp.a ?? null}
        initialTab={sp.tab === 'assign' && (profile.role === 'teacher' || profile.role === 'admin') ? 'assign' : sp.a ? (profile.role === 'teacher' || profile.role === 'admin' ? 'assign' : 'lesson') : null}
      />
    </AppShell>
  )
}
