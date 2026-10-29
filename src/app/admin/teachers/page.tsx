import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import Avatar from '@/components/Avatar'
import { PageIntro, Empty, Notice, anim, stagger, plural, one, type One } from '@/components/adminUi'
import { UserCog, X, Plus } from 'lucide-react'

async function addAssignment(formData: FormData) {
  'use server'
  await requireAdmin()
  const teacherId = formData.get('teacher_id') as string
  const subjectId = formData.get('subject_id') as string
  const groupId = formData.get('group_id') as string
  if (!teacherId || !subjectId || !groupId) return

  const supabase = await createClient()
  await supabase.from('teacher_subjects').insert({ teacher_id: teacherId, subject_id: subjectId, group_id: groupId })
  revalidatePath('/admin/teachers')
}

async function deleteAssignment(formData: FormData) {
  'use server'
  await requireAdmin()
  const id = formData.get('id') as string
  const supabase = await createClient()
  await supabase.from('teacher_subjects').delete().eq('id', id)
  revalidatePath('/admin/teachers')
}

type Person = { id: string; full_name: string | null; email: string | null; avatar_url: string | null }
type Assignment = { id: string; teacher_id: string; subjects: One<{ name: string }>; groups: One<{ name: string }> }

export default async function TeachersPage() {
  const supabase = await createClient()

  const { data: teachers } = await supabase.from('profiles').select('*').eq('role', 'teacher').order('full_name')
  const { data: subjects } = await supabase.from('subjects').select('*').order('name')
  const { data: groups } = await supabase.from('groups').select('*').order('name')
  const { data: assignments } = await supabase
    .from('teacher_subjects')
    .select('id, teacher_id, subjects(name), groups(name)')
    .order('id')

  const teacherList = (teachers ?? []) as unknown as Person[]
  const subjectList = (subjects ?? []) as unknown as { id: string; name: string }[]
  const groupList = (groups ?? []) as unknown as { id: string; name: string }[]
  const assignList = (assignments ?? []) as unknown as Assignment[]

  const byTeacher = new Map<string, Assignment[]>()
  for (const a of assignList) {
    const cur = byTeacher.get(a.teacher_id) ?? []
    cur.push(a)
    byTeacher.set(a.teacher_id, cur)
  }

  const total = assignList.length

  return (
    <div className="max-w-3xl">
      <PageIntro
        icon={UserCog}
        title="Назначения"
        hint={`${total} ${plural(total, ['назначение', 'назначения', 'назначений'])} · ${teacherList.length} ${plural(teacherList.length, ['преподаватель', 'преподавателя', 'преподавателей'])}`}
      />

      {teacherList.length === 0 && (
        <Notice>
          Пока нет ни одного преподавателя. Сгенерируйте код с ролью «Преподаватель» и попросите зарегистрироваться.
        </Notice>
      )}

      {teacherList.length > 0 && (subjectList.length === 0 || groupList.length === 0) && (
        <Notice>Чтобы назначать, сначала добавьте хотя бы один предмет и одну группу.</Notice>
      )}

      {teacherList.length > 0 && (
        <form
          action={addAssignment}
          className="admin-rise mb-6 space-y-3 rounded-xl border p-4 sm:p-5"
          style={{ ...cardStyle, ...anim(80) }}
        >
          <div className="space-y-1">
            <label className="block text-sm font-medium">Преподаватель</label>
            <select name="teacher_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              {teacherList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name || t.email}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-sm font-medium">Предмет</label>
              <select name="subject_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                {subjectList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium">Группа</label>
              <select name="group_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                {groupList.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            className={buttonClass + ' inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 sm:w-auto'}
            style={buttonStyle}
          >
            <Plus size={16} />
            Назначить
          </button>
        </form>
      )}

      {teacherList.length > 0 && total === 0 && <Empty>Пока нет назначений. Создайте первое выше.</Empty>}

      <div className="space-y-3">
        {teacherList.map((t, i) => {
          const mine = byTeacher.get(t.id) ?? []
          const name = t.full_name || t.email || '—'
          return (
            <div
              key={t.id}
              className="admin-rise rounded-xl border p-4"
              style={{ ...cardStyle, ...stagger(i, 160, 60) }}
            >
              <div className="flex items-center gap-3">
                <Avatar name={name} role="teacher" avatarUrl={t.avatar_url} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{name}</div>
                  <div className="truncate text-xs text-gray-500">{t.email}</div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={
                    mine.length > 0
                      ? { background: 'var(--tint-red)', color: 'var(--color-primary)' }
                      : { background: 'var(--tint-amber)', color: '#B45309' }
                  }
                >
                  {mine.length > 0
                    ? `${mine.length} ${plural(mine.length, ['назначение', 'назначения', 'назначений'])}`
                    : 'Нет назначений'}
                </span>
              </div>

              {mine.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {mine.map((a) => (
                    <div
                      key={a.id}
                      className="inline-flex items-center gap-1 rounded-full border py-1 pl-3 pr-1 text-xs"
                      style={{ borderColor: 'var(--color-border)', background: 'var(--tint-neutral)' }}
                    >
                      <span className="font-semibold">{one(a.subjects)?.name ?? '—'}</span>
                      <span className="text-gray-400">·</span>
                      <span>{one(a.groups)?.name ?? '—'}</span>
                      <form action={deleteAssignment} className="inline-flex">
                        <input type="hidden" name="id" value={a.id} />
                        <button
                          aria-label="Удалить назначение"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-[var(--tint-red)] hover:text-[var(--color-primary)]"
                        >
                          <X size={13} />
                        </button>
                      </form>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
