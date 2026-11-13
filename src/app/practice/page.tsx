import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { cardStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { LOCALES, type Key } from '@/lib/i18n/dict'
import { isNonAcademic } from '@/lib/academicRoles'
import { Briefcase, Building2, ChevronRight } from 'lucide-react'
import NewPractice from './NewPractice'

// Список практик. Что видно — решает RLS (practice_row_visible): группа студента/ребёнка,
// руководитель, автор, куратор, администрация.

export default async function PracticeListPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard')
  const role: string = profile.role

  const { data: list } = await supabase
    .from('practices')
    .select('id, kind, title, company, starts_on, ends_on, result_type, groups(name), supervisor:profiles!practices_supervisor_id_fkey(full_name)')
    .order('starts_on', { ascending: false })

  // группы, где можно создать практику: администрация — все, преподаватель — где ведёт предметы
  let groups: { id: string; name: string }[] = []
  if (role === 'admin' || role === 'deputy') {
    const { data } = await supabase.from('groups').select('id, name').order('name')
    groups = data ?? []
  } else if (role === 'teacher') {
    const { data } = await supabase.from('teacher_subjects').select('group_id, groups(id, name)').eq('teacher_id', user.id)
    const m = new Map<string, string>()
    for (const r of data ?? []) {
      const g = (Array.isArray(r.groups) ? r.groups[0] : r.groups) as { id: string; name: string } | null
      if (g) m.set(g.id, g.name)
    }
    groups = [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }

  const locale = LOCALES[lang]
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const fmt = (d: string) => new Date(d + 'T12:00:00+05:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const status = (s: string, e: string) =>
    today < s ? { l: t('pr.status_soon'), c: '#2563eb' } : today > e ? { l: t('pr.status_done'), c: '#6b7280' } : { l: t('pr.status_now'), c: '#15803d' }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
            <Briefcase size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('pr.title')}</h1>
            <p className="text-sm text-gray-500">{t('pr.hint')}</p>
          </div>
        </div>

        {groups.length > 0 && <NewPractice groups={groups} />}

        {(list ?? []).length === 0 ? (
          <p className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>{t('pr.none')}</p>
        ) : (
          <div className="grid gap-2">
            {(list ?? []).map((p) => {
              const st = status(p.starts_on, p.ends_on)
              const g = (Array.isArray(p.groups) ? p.groups[0] : p.groups) as { name: string } | null
              const sup = (Array.isArray(p.supervisor) ? p.supervisor[0] : p.supervisor) as { full_name: string | null } | null
              return (
                <Link key={p.id} href={`/practice/${p.id}`} className="flex items-center gap-3 rounded-xl border p-3 hover:bg-black/5 sm:p-4" style={cardStyle}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="truncate">{p.title}</span>
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ color: st.c, background: `${st.c}1a` }}>{st.l}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {t(`pr.k_${p.kind}` as Key)} · {g?.name ?? ''} · {t('pr.dates', { from: fmt(p.starts_on), to: fmt(p.ends_on) })}
                      {sup?.full_name ? ` · ${sup.full_name}` : ''}
                    </p>
                    {p.company && <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><Building2 size={12} /> {p.company}</p>}
                  </div>
                  <ChevronRight size={18} className="shrink-0 text-gray-400" />
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
