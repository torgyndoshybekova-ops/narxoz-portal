import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { STATUS, currentAcademicYear } from '@/lib/thesis'
import { FileText, ChevronRight } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import AfterCollegeLink from '@/components/AfterCollegeLink'
import { isNonAcademic } from '@/lib/academicRoles'
import { requireActionRole } from '@/lib/actionRole'
import { failed } from '@/lib/feedback'

async function submitThesis(formData: FormData) {
  'use server'
  const title = String(formData.get('title') || '').trim().slice(0, 200)
  const description = String(formData.get('description') || '').trim().slice(0, 2000)
  const supervisorId = String(formData.get('supervisor_id') || '')
  if (!title || !supervisorId) return
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/thesis', ['student'])
  const { error } = await supabase.from('theses').insert({
    student_id: user.id,
    supervisor_id: supervisorId,
    title,
    description: description || null,
    academic_year: currentAcademicYear(),
  })
  if (error) failed('/thesis', error.message)
  redirect('/thesis')
}

export default async function ThesisPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
      >
        <FileText size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          {t('th.1')}
        </h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
    </div>
  )
  const after = <AfterCollegeLink t={t} />

  // ===== СТУДЕНТ =====
  if (profile.role === 'student') {
    const { data: mine } = await supabase.from('theses').select('id').eq('student_id', user.id).maybeSingle()
    if (mine) redirect(`/thesis/${mine.id}`)

    const { data: teachers } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('role', 'teacher')
      .order('full_name')

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(t('th.2'))}
          {after}
          <form action={submitThesis} className="flex flex-col gap-4 rounded-2xl border p-5" style={cardStyle}>
            <div>
              <label className="mb-1 block text-sm font-medium">{t('th.3')}</label>
              <input
                name="title"
                required
                maxLength={200}
                placeholder={t('th.4')}
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">{t('msg.83')}</label>
              <textarea
                name="description"
                rows={4}
                maxLength={2000}
                placeholder={t('th.5')}
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">{t('th.6')}</label>
              <select name="supervisor_id" required defaultValue="" className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                <option value="" disabled>
                  {t('th.7')}
                </option>
                {(teachers ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
              {t('th.8')}
            </button>
          </form>
        </div>
      </AppShell>
    )
  }

  // ===== РОДИТЕЛЬ =====
  if (profile.role === 'parent') {
    if (profile.child_id) {
      const { data: t } = await supabase.from('theses').select('id').eq('student_id', profile.child_id).maybeSingle()
      if (t) redirect(`/thesis/${t.id}`)
    }
    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header(t('th.9'))}
          {after}
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('th.10')}
          </div>
        </div>
      </AppShell>
    )
  }

  // ===== ПРЕПОДАВАТЕЛЬ / АДМИН =====
  const { data: theses } = await supabase.from('theses').select('*').order('created_at', { ascending: false })
  const list = theses ?? []

  const ids = Array.from(new Set(list.flatMap((t) => [t.student_id, t.supervisor_id])))
  const people = new Map<string, { full_name: string | null; email: string | null; avatar_url: string | null }>()
  if (ids.length) {
    const { data: ps } = await supabase.from('profiles').select('id, full_name, email, avatar_url').in('id', ids)
    for (const p of ps ?? []) people.set(p.id, p)
  }

  const order: Record<string, number> = { pending: 0, approved: 1, rejected: 2, defended: 3 }
  const sorted = [...list].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9))
  const pendingCount = list.filter((t) => t.status === 'pending').length

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {header(pendingCount > 0 ? t('th.11', { pendingCount }) : t('th.12'))}
        {after}
        {sorted.length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
            {t('th.13')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sorted.map((th) => {
              const st = STATUS[th.status] ?? STATUS.pending
              const stu = people.get(th.student_id)
              const sup = people.get(th.supervisor_id)
              const stuName = stu?.full_name || stu?.email || '—'
              return (
                <Link
                  key={th.id}
                  href={`/thesis/${th.id}`}
                  className="flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]"
                  style={cardStyle}
                >
                  <Avatar name={stuName} role="student" avatarUrl={stu?.avatar_url ?? null} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{th.title}</div>
                    <div className="truncate text-xs text-gray-500">
                      {stuName}
                      {profile.role === 'admin' ? t('th.sup_x', { name: sup?.full_name || sup?.email || '—' }) : ''}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{ background: st.bg, color: st.color }}
                  >
                    {t(st.label)}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-gray-400" />
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
