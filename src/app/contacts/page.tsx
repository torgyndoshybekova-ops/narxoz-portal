import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import ContactsList, { type ContactGroup } from '@/components/ContactsList'
import AdminRequestForm, { type MyRequest } from '@/components/AdminRequestForm'
import { getI18n } from '@/lib/i18n/server'

type Person = { id: string; email: string; role: string }

export default async function ContactsPage() {
  const { t } = await getI18n()
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const { data: peopleRaw } = await supabase
    .from('profiles')
    .select('*, groups!profiles_group_id_fkey(name)')
    .order('full_name')

  // Приватность на уровне БД: настоящие адреса лежат в profile_private, и RLS отдаёт только разрешённые
  // (свой, сотрудников, а админу и преподавателям — все). В profiles у студентов и родителей только маска.
  const { data: privateRows } = await supabase.from('profile_private').select('id, email')
  const realEmail = new Map(((privateRows || []) as { id: string; email: string }[]).map((r) => [r.id, r.email]))
  const people = ((peopleRaw || []) as (Person & Record<string, unknown>)[]).map((p) => ({
    ...p,
    email: realEmail.get(p.id) ?? (p.email?.includes('***@') ? '' : p.email ?? ''),
  }))

  const { data: dmContacts } = await supabase.rpc('get_dm_contacts')
  const messageableIds = ((dmContacts || []) as { id: string }[]).map((c) => c.id)

  // Заявки администрации (только студенты и родители)
  const canRequest = profile.role === 'student' || profile.role === 'parent'
  let myRequests: MyRequest[] = []
  if (canRequest) {
    const { data: reqs } = await supabase
      .from('admin_requests')
      .select('id, subject, status, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(5)
    myRequests = (reqs || []) as MyRequest[]
  }

  // Группы и кураторы — для разделения студентов и родителей по группам
  const { data: groupsRaw } = await supabase.from('groups').select('id, name, homeroom_teacher_id').order('name')
  const groups = (groupsRaw || []) as ContactGroup[]

  // Предметы и группы преподавателей (для карточки человека)
  const { data: ts } = await supabase
    .from('teacher_subjects')
    .select('teacher_id, group_id, subjects(name), groups(name)')
  const teaching: Record<string, string[]> = {}
  for (const row of (ts || []) as unknown as {
    teacher_id: string
    group_id: string
    subjects: { name: string } | { name: string }[] | null
    groups: { name: string } | { name: string }[] | null
  }[]) {
    const s = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects
    const g = Array.isArray(row.groups) ? row.groups[0] : row.groups
    if (!s) continue
    ;(teaching[row.teacher_id] ||= []).push(g ? `${s.name} — ${g.name}` : s.name)
  }

  const myGroupIds = new Set<string>()
  if (profile.role === 'student' && profile.group_id) myGroupIds.add(profile.group_id)
  if (profile.role === 'parent' && profile.child_id) {
    const child = people.find((p) => p.id === profile.child_id) as { group_id?: string | null } | undefined
    if (child?.group_id) myGroupIds.add(child.group_id)
  }
  if (profile.role === 'teacher') {
    for (const g of groups) if (g.homeroom_teacher_id === user.id) myGroupIds.add(g.id)
    for (const row of (ts || []) as { teacher_id: string; group_id: string }[]) if (row.teacher_id === user.id) myGroupIds.add(row.group_id)
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-3xl space-y-6 sm:space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('msg.77')}</h1>
          <p className="text-gray-500 mt-1 text-sm">{t('msg.78')}</p>
        </div>

        {canRequest && <AdminRequestForm userId={user.id} requests={myRequests} />}

        <ContactsList
          people={people as never}
          messageableIds={messageableIds}
          groups={groups}
          myGroupIds={[...myGroupIds]}
          viewerId={user.id}
          teaching={teaching}
        />
      </div>
    </AppShell>
  )
}
