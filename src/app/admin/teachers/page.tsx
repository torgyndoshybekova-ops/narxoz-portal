import { done, failed, applied } from '@/lib/feedback'
import { adminOnly } from '@/lib/adminOnly'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import Avatar from '@/components/Avatar'
import { PageIntro, Empty, Notice, anim, stagger, plural, one, type One } from '@/components/adminUi'
import { UserCog, X, Plus } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

async function addAssignment(formData: FormData) {
  'use server'
  await requireAdmin(['deputy'])
  const teacherId = formData.get('teacher_id') as string
  const subjectId = formData.get('subject_id') as string
  const groupId = formData.get('group_id') as string
  if (!teacherId || !subjectId || !groupId) return

  const supabase = await createClient()
  const { error } = await supabase.from('teacher_subjects').insert({ teacher_id: teacherId, subject_id: subjectId, group_id: groupId })
  if (error) failed('/admin/teachers', error.message)
  revalidatePath('/admin/teachers')
  done('/admin/teachers', 'fb.added')
}

async function deleteAssignment(formData: FormData) {
  'use server'
  await requireAdmin(['deputy'])
  const id = formData.get('id') as string
  const supabase = await createClient()
  applied('/admin/teachers', await supabase.from('teacher_subjects').delete().eq('id', id).select('id'))
  revalidatePath('/admin/teachers')
  done('/admin/teachers', 'fb.deleted')
}

type Person = { id: string; full_name: string | null; email: string | null; avatar_url: string | null }
type Assignment = { id: string; teacher_id: string; subjects: One<{ name: string }>; groups: One<{ name: string }> }

export default async function TeachersPage() {
  await adminOnly(['deputy'])
  const { t, tp } = await getI18n()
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
        title={t('adm.23')}
        hint={t('adm.pair', { a: total, aw: tp('adm.w_assign', total), b: teacherList.length, bw: tp('adm.w_teacher', teacherList.length) })}
      />

      {teacherList.length === 0 && (
        <Notice>
          {t('adm.68')}
        </Notice>
      )}

      {teacherList.length > 0 && (subjectList.length === 0 || groupList.length === 0) && (
        <Notice>{t('adm.69')}</Notice>
      )}

      {teacherList.length > 0 && (
        <form
          action={addAssignment}
          className="admin-rise mb-6 space-y-3 rounded-xl border p-4 sm:p-5"
          style={{ ...cardStyle, ...anim(80) }}
        >
          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('grades.18')}</label>
            <select name="teacher_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              {teacherList.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.full_name || tc.email}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('grades.12')}</label>
              <select name="subject_id" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                {subjectList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium">{t('adm.70')}</label>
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
            {t('adm.71')}
          </button>
        </form>
      )}

      {teacherList.length > 0 && total === 0 && <Empty>{t('adm.72')}</Empty>}

      <div className="space-y-3">
        {teacherList.map((tc, i) => {
          const mine = byTeacher.get(tc.id) ?? []
          const name = tc.full_name || tc.email || '—'
          return (
            <div
              key={tc.id}
              className="admin-rise rounded-xl border p-4"
              style={{ ...cardStyle, ...stagger(i, 160, 60) }}
            >
              <div className="flex items-center gap-3">
                <Avatar name={name} role="teacher" avatarUrl={tc.avatar_url} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{name}</div>
                  <div className="truncate text-xs text-gray-500">{tc.email}</div>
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
                    ? t('adm.count_word', { count: mine.length, word: tp('adm.w_assign', mine.length) })
                    : t('adm.73')}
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
                          aria-label={t('adm.74')}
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
