import { done, failed } from '@/lib/feedback'
import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { PageIntro, Empty, anim, stagger, plural } from '@/components/adminUi'
import { BookOpen, Plus } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

async function addSubject(formData: FormData) {
  'use server'
  await requireAdmin(['deputy'])
  const name = formData.get('name') as string
  if (!name) return
  const supabase = await createClient()
  const { error } = await supabase.from('subjects').insert({ name: name.trim().slice(0, 150) })
  if (error) failed('/admin/subjects', error.message)
  revalidatePath('/admin/subjects')
  done('/admin/subjects', 'fb.added')
}

export default async function SubjectsPage() {
  await adminOnly(['deputy'])
  const { t, tp } = await getI18n()
  const supabase = await createClient()
  const [subjectsRes, assignsRes] = await Promise.all([
    supabase.from('subjects').select('*').order('name'),
    supabase.from('teacher_subjects').select('subject_id, teacher_id, group_id'),
  ])

  const subjects = (subjectsRes.data ?? []) as unknown as { id: string; name: string }[]

  const stats = new Map<string, { teachers: Set<string>; groups: Set<string> }>()
  for (const a of assignsRes.data ?? []) {
    const cur = stats.get(a.subject_id) ?? { teachers: new Set<string>(), groups: new Set<string>() }
    cur.teachers.add(a.teacher_id)
    cur.groups.add(a.group_id)
    stats.set(a.subject_id, cur)
  }

  const n = subjects.length

  return (
    <div className="max-w-3xl">
      <PageIntro
        icon={BookOpen}
        title={t('adm.21')}
        hint={t('adm.subjects_in', { n, word: tp('adm.w_subject', n) })}
      />

      <form
        action={addSubject}
        className="admin-rise mb-6 flex flex-col gap-2 rounded-xl border p-4 sm:flex-row"
        style={{ ...cardStyle, ...anim(80) }}
      >
        <input
          name="name"
          required
          placeholder={t('adm.75')}
          className={inputClass + ' min-h-[44px]'}
          style={inputStyle}
        />
        <button
          className={buttonClass + ' inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap'}
          style={buttonStyle}
        >
          <Plus size={16} />
          {t('adm.76')}
        </button>
      </form>

      {n === 0 && <Empty>{t('adm.77')}</Empty>}

      <div className="grid gap-3 sm:grid-cols-2">
        {subjects.map((s, i) => {
          const st = stats.get(s.id)
          const tn = st?.teachers.size ?? 0
          const g = st?.groups.size ?? 0
          return (
            <Link
              key={s.id}
              href="/admin/teachers"
              className="admin-card admin-rise flex items-center gap-3 rounded-xl border p-4"
              style={{ ...cardStyle, ...stagger(i, 160) }}
            >
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
              >
                <BookOpen size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{s.name}</div>
                <div className="truncate text-xs text-gray-500">
                  {tn === 0
                    ? t('adm.78')
                    : t('adm.pair', { a: tn, aw: tp('adm.w_teacher', tn), b: g, bw: tp('adm.w_group', g) })}
                </div>
              </div>
              {tn === 0 && (
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ background: 'var(--tint-amber)', color: '#B45309' }}
                >
                  {t('adm.79')}
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
