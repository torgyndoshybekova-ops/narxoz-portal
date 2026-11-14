import { done, failed, applied } from '@/lib/feedback'
import { adminOnly } from '@/lib/adminOnly'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import AutoSubmitSelect from '@/components/AutoSubmitSelect'
import Avatar from '@/components/Avatar'
import { PageIntro, Empty, anim, stagger, plural } from '@/components/adminUi'
import { Users, FolderX, Star, Plus, ChevronDown, ShieldCheck, GraduationCap } from 'lucide-react'
import ConfirmSubmit from '@/components/ConfirmSubmit'
import { getI18n } from '@/lib/i18n/server'

const NARXOZ_RED = '#C41230'

// курс группы из формы: 1–4 или «не указан» (база тоже проверяет)
function courseOf(formData: FormData): number | null {
  const n = Number(formData.get('course'))
  return n >= 1 && n <= 4 ? n : null
}

async function setCourse(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const groupId = String(formData.get('group_id') || '')
  if (!groupId) return
  const supabase = await createClient()
  applied('/admin/groups', await supabase.from('groups').update({ course: courseOf(formData) }).eq('id', groupId).select('id'))
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.saved')
}

// новый учебный год: все группы на курс выше (БК-131 → БК-231), выпускной 4-й курс не трогаем
async function promoteGroups() {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const supabase = await createClient()
  const { error } = await supabase.rpc('promote_groups')
  if (error) failed('/admin/groups', error.message)
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.promoted')
}

async function addGroup(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const name = formData.get('name') as string
  const base = String(formData.get('entry_base') || '')
  const course = courseOf(formData)
  if (!name) return
  const supabase = await createClient()
  const { error } = await supabase.from('groups').insert({ name: name.trim().slice(0, 50), entry_base: base === '9' || base === '11' ? base : null, course })
  if (error) failed('/admin/groups', error.message)
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.added')
}

async function changeStudentGroup(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const studentId = formData.get('student_id') as string
  const groupId = formData.get('group_id') as string
  if (!studentId) return
  const supabase = await createClient()
  // только студенты: группу преподавателя или сотрудника так не поменять
  applied('/admin/groups', await supabase
    .from('profiles')
    .update({ group_id: groupId || null })
    .eq('id', studentId)
    .eq('role', 'student')
    .select('id'))
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.saved')
}

async function setMonitor(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const studentId = formData.get('student_id') as string
  const groupId = formData.get('group_id') as string
  const makeMonitor = formData.get('make_monitor') === '1'
  const supabase = await createClient()

  // одним запросом в базе: прежний староста снимается, новый назначается (set_group_monitor)
  const { error } = await supabase.rpc('set_group_monitor', { p_group: groupId, p_student: studentId, p_on: makeMonitor })
  if (error) failed('/admin/groups', error.message)
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.saved')
}

// основа группы: после 9 или после 11 класса (после 11-го — сразу 2 курс, своя программа)
async function setEntryBase(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const groupId = String(formData.get('group_id') || '')
  const base = String(formData.get('entry_base') || '')
  if (!groupId) return
  const supabase = await createClient()
  applied('/admin/groups', await supabase
    .from('groups')
    .update({ entry_base: base === '9' || base === '11' ? base : null })
    .eq('id', groupId)
    .select('id'))
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.saved')
}

async function setHomeroomTeacher(formData: FormData) {
  'use server'
  await requireAdmin(['deputy', 'registrar'])
  const groupId = formData.get('group_id') as string
  const teacherId = formData.get('teacher_id') as string
  if (!groupId) return
  const supabase = await createClient()
  applied('/admin/groups', await supabase
    .from('groups')
    .update({ homeroom_teacher_id: teacherId || null })
    .eq('id', groupId)
    .select('id'))
  revalidatePath('/admin/groups')
  done('/admin/groups', 'fb.saved')
}

type StudentRow = {
  id: string
  full_name: string | null
  email: string
  group_id: string | null
  is_group_monitor: boolean | null
  avatar_url: string | null
}

type TeacherRow = {
  id: string
  full_name: string | null
  email: string
}

async function StudentRowItem({
  student,
  groups,
  muted,
}: {
  student: StudentRow
  groups: { id: string; name: string }[]
  muted?: boolean
}) {
  const { t, tp } = await getI18n()
  const isMonitor = !!student.is_group_monitor
  const name = student.full_name || student.email

  return (
    <div
      className="admin-row flex flex-wrap items-center gap-3 px-4 py-3"
      style={{ borderTop: '1px solid var(--color-border)' }}
    >
      <Avatar name={name} role="student" avatarUrl={student.avatar_url} size={36} />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-sm">{name}</span>
        {isMonitor && (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ background: 'var(--tint-red)', color: NARXOZ_RED }}
          >
            <Star size={10} fill={NARXOZ_RED} />
            {t('adm.56')}
          </span>
        )}
      </div>

      {!muted && student.group_id && (
        <form action={setMonitor} className="shrink-0">
          <input type="hidden" name="student_id" value={student.id} />
          <input type="hidden" name="group_id" value={student.group_id} />
          <input type="hidden" name="make_monitor" value={isMonitor ? '0' : '1'} />
          <button
            type="submit"
            className="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors"
            style={
              isMonitor
                ? { borderColor: 'var(--color-border)', color: '#8A8681' }
                : { borderColor: NARXOZ_RED, color: NARXOZ_RED }
            }
          >
            {isMonitor ? t('adm.57') : t('adm.58')}
          </button>
        </form>
      )}

      <form action={changeStudentGroup} className="shrink-0">
        <input type="hidden" name="student_id" value={student.id} />
        <AutoSubmitSelect
          name="group_id"
          defaultValue={student.group_id ?? ''}
          options={[{ value: '', label: t('adm.59') }, ...groups.map((g) => ({ value: g.id, label: g.name }))]}
        />
      </form>
    </div>
  )
}

export default async function GroupsPage() {
  await adminOnly(['deputy', 'registrar'])
  const { t, tp } = await getI18n()
  const supabase = await createClient()
  const { data: groups } = await supabase.from('groups').select('*').order('name')
  const { data: students } = await supabase
    .from('profiles')
    .select('id, full_name, email, group_id, is_group_monitor, avatar_url')
    .eq('role', 'student')
    .order('full_name')
  const { data: teachers } = await supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('role', 'teacher')
    .order('full_name')

  const groupList = (groups ?? []) as unknown as { id: string; name: string; homeroom_teacher_id: string | null; entry_base: '9' | '11' | null; course: number | null }[]
  const studentList = (students ?? []) as unknown as StudentRow[]
  const teacherList = (teachers ?? []) as unknown as TeacherRow[]
  const teacherName = new Map(teacherList.map((t) => [t.id, t.full_name || t.email]))

  const studentsByGroup = new Map<string, StudentRow[]>()
  const unassigned: StudentRow[] = []
  studentList.forEach((s) => {
    if (!s.group_id) {
      unassigned.push(s)
      return
    }
    const list = studentsByGroup.get(s.group_id) || []
    list.push(s)
    studentsByGroup.set(s.group_id, list)
  })

  const gN = groupList.length
  const sN = studentList.length

  return (
    <div className="max-w-3xl">
      <PageIntro
        icon={Users}
        title={t('adm.20')}
        hint={t('adm.pair', { a: gN, aw: tp('adm.w_group', gN), b: sN, bw: tp('adm.w_student', sN) })}
      />

      <form
        action={addGroup}
        className="admin-rise mb-6 flex flex-col gap-2 rounded-xl border p-4 sm:flex-row"
        style={{ ...cardStyle, ...anim(80) }}
      >
        <input
          name="name"
          required
          placeholder={t('adm.60')}
          className={inputClass + ' min-h-[44px]'}
          style={inputStyle}
        />
        <select name="course" defaultValue="" aria-label={t('grp.course')} className={inputClass + ' min-h-[44px] sm:w-36'} style={inputStyle}>
          <option value="">{t('grp.course_none')}</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{t('grp.course_n', { n })}</option>)}
        </select>
        <select name="entry_base" defaultValue="" aria-label={t('grb.base')} className={inputClass + ' min-h-[44px] sm:w-56'} style={inputStyle}>
          <option value="">{t('grb.none')}</option>
          <option value="9">{t('grb.after9')}</option>
          <option value="11">{t('grb.after11')}</option>
        </select>
        <button
          className={buttonClass + ' inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap'}
          style={buttonStyle}
        >
          <Plus size={16} />
          {t('adm.61')}
        </button>
      </form>

      {gN > 0 && (
        <form action={promoteGroups} className="admin-rise mb-6 flex flex-wrap items-center gap-3 rounded-xl border p-4" style={{ ...cardStyle, ...anim(110) }}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}>
            <GraduationCap size={18} />
          </div>
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-sm font-medium">{t('grp.promote')}</p>
            <p className="text-xs text-gray-500">{t('grp.promote_hint')}</p>
          </div>
          <ConfirmSubmit message={t('grp.promote_q')} className={buttonClass + ' inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap'} style={buttonStyle}>
            {t('grp.promote_btn')}
          </ConfirmSubmit>
        </form>
      )}

      {gN === 0 && <Empty>{t('adm.62')}</Empty>}

      {gN > 0 && (
        <p className="admin-rise mb-3 text-xs text-gray-500" style={anim(140)}>
          {t('adm.63')}
        </p>
      )}

      <div className="space-y-4">
        {groupList.map((g, i) => {
          const list = studentsByGroup.get(g.id) || []
          const monitor = list.find((s) => s.is_group_monitor)
          return (
            <details
              key={g.id}
              open
              className="admin-rise overflow-hidden rounded-xl border"
              style={{ ...cardStyle, ...stagger(i, 180, 70) }}
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: 'var(--tint-red)', color: NARXOZ_RED }}
                >
                  <Users size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-display font-semibold leading-tight">
                    {g.name}
                    {g.course && (
                      <span className="rounded-full px-2 py-0.5 font-sans text-[11px] font-medium" style={{ background: 'var(--tint-red)', color: NARXOZ_RED }}>
                        {t('grp.course_n', { n: g.course })}
                      </span>
                    )}
                    {g.entry_base && (
                      <span className="rounded-full px-2 py-0.5 font-sans text-[11px] font-medium" style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}>
                        {g.entry_base === '11' ? t('grb.short11') : t('grb.short9')}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-gray-500">
                    {monitor ? t('adm.monitor_is', { name: monitor.full_name || monitor.email }) : t('adm.64')}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={{ background: 'var(--tint-red)', color: NARXOZ_RED }}
                >
                  {t('adm.count_word', { count: list.length, word: tp('adm.w_student', list.length) })}
                </span>
                <ChevronDown size={16} className="chev shrink-0 text-gray-400" />
              </summary>

              <div
                className="flex flex-wrap items-center gap-3 px-4 py-3"
                style={{ borderTop: '1px solid var(--color-border)', background: 'var(--color-bg)' }}
              >
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                  style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}
                >
                  <ShieldCheck size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-gray-500">{t('adm.65')}</p>
                  <p className="truncate text-sm font-medium">
                    {g.homeroom_teacher_id ? teacherName.get(g.homeroom_teacher_id) ?? '—' : t('adm.66')}
                  </p>
                </div>
                <form action={setCourse} className="shrink-0">
                  <input type="hidden" name="group_id" value={g.id} />
                  <AutoSubmitSelect
                    name="course"
                    defaultValue={g.course ? String(g.course) : ''}
                    options={[{ value: '', label: t('grp.course_none') }, ...[1, 2, 3, 4].map((n) => ({ value: String(n), label: t('grp.course_n', { n }) }))]}
                  />
                </form>
                <form action={setEntryBase} className="shrink-0">
                  <input type="hidden" name="group_id" value={g.id} />
                  <AutoSubmitSelect
                    name="entry_base"
                    defaultValue={g.entry_base ?? ''}
                    options={[{ value: '', label: t('grb.none') }, { value: '9', label: t('grb.after9') }, { value: '11', label: t('grb.after11') }]}
                  />
                </form>
                <form action={setHomeroomTeacher} className="shrink-0">
                  <input type="hidden" name="group_id" value={g.id} />
                  <AutoSubmitSelect
                    name="teacher_id"
                    defaultValue={g.homeroom_teacher_id ?? ''}
                    options={[{ value: '', label: t('adm.66') }, ...teacherList.map((t) => ({ value: t.id, label: t.full_name || t.email }))]}
                  />
                </form>
              </div>

              {list.length === 0 ? (
                <p
                  className="px-4 py-5 text-center text-sm text-gray-500"
                  style={{ borderTop: '1px solid var(--color-border)' }}
                >
                  {t('grades.33')}
                </p>
              ) : (
                list.map((s) => <StudentRowItem key={s.id} student={s} groups={groupList} />)
              )}
            </details>
          )
        })}

        {unassigned.length > 0 && (
          <details
            open
            className="admin-rise overflow-hidden rounded-xl border"
            style={{ ...cardStyle, ...stagger(gN, 180, 70) }}
          >
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: 'var(--tint-neutral)', color: '#8A8681' }}
              >
                <FolderX size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold leading-tight">{t('adm.59')}</div>
                <div className="text-xs text-gray-500">{t('adm.67')}</div>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                style={{ background: 'var(--tint-neutral)', color: 'var(--color-ink)' }}
              >
                {unassigned.length}
              </span>
              <ChevronDown size={16} className="chev shrink-0 text-gray-400" />
            </summary>
            {unassigned.map((s) => (
              <StudentRowItem key={s.id} student={s} groups={groupList} muted />
            ))}
          </details>
        )}
      </div>
    </div>
  )
}
