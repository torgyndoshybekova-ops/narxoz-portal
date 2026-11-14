import { createAdminClient } from '@/lib/supabase/admin'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { getI18n } from '@/lib/i18n/server'
import { HeartPulse, Siren, Brain, HandHeart, ChevronRight, Wrench } from 'lucide-react'
import CertUpload from './CertUpload'
import { fmtDate, surface, type Benefit, type Cert, type SupportKind } from '@/lib/health'

// Студент и родитель: справки от врача, льготы, вход к психологу и (для старосты) вызов медсестры
export default async function HealthPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name, email, avatar_url, child_id, is_group_monitor')
    .eq('id', user.id)
    .single()
  if (!profile) redirect('/login')
  if (profile.role !== 'student' && profile.role !== 'parent') redirect('/dashboard')
  const isParent = profile.role === 'parent'
  const studentId: string | null = isParent ? profile.child_id : user.id

  const [{ data: cs }, { data: bs }, { data: ss }] = studentId
    ? await Promise.all([
        supabase.from('med_certificates').select('id, student_id, date_from, date_to, file_name, note, status, review_note, excused_count, created_at, storage_path, uploaded_by').eq('student_id', studentId).order('created_at', { ascending: false }).limit(30),
        supabase.from('social_benefits').select('category, doc_until').eq('student_id', studentId),
        supabase.from('social_support').select('kind, given_on').eq('student_id', studentId).order('given_on', { ascending: false }).limit(10),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }]
  const rows = (cs || []) as (Cert & { storage_path: string; uploaded_by: string })[]
  const paths = rows.map((r) => r.storage_path)
  const { data: signed } = paths.length ? await supabase.storage.from('medical').createSignedUrls(paths, 600) : { data: [] }
  // родитель смотрит медсправки ребёнка — это чужие медданные, отмечаем в журнале
  if (isParent && paths.length) {
    await createAdminClient().rpc('audit_event_server', { p_actor: user.id, p_action: 'VIEW', p_table: 'med_certificates', p_row: studentId, p_details: { count: paths.length } })
  }
  const urlOf = new Map((signed || []).map((s) => [s.path, s.signedUrl]))
  const certs: Cert[] = rows.map(({ storage_path, uploaded_by, ...c }) => ({ ...c, url: urlOf.get(storage_path) ?? null, mine: uploaded_by === user.id }))
  const benefits = (bs || []) as { category: Benefit; doc_until: string | null }[]
  const support = (ss || []) as { kind: SupportKind; given_on: string }[]

  const card = 'flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]'

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: 'var(--color-primary)' }}>
            <HeartPulse size={22} />
          </div>
          <h1 className="font-display text-2xl font-bold">{t('nav.health')}</h1>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {!isParent && profile.is_group_monitor && (
            <Link href="/help" className={card} style={{ ...surface, borderColor: '#FCA5A5' }}>
              <Siren size={20} className="shrink-0 text-red-600" />
              <span className="flex-1 text-sm font-medium">{t('hl.h_help_card')}</span>
              <ChevronRight size={16} className="text-gray-400" />
            </Link>
          )}
          {!isParent && profile.is_group_monitor && (
            <Link href="/tech/call" className={card} style={{ ...surface, borderColor: '#93C5FD' }}>
              <Wrench size={20} className="shrink-0" style={{ color: '#2563EB' }} />
              <span className="flex-1 text-sm font-medium">{t('tc.h_card')}</span>
              <ChevronRight size={16} className="text-gray-400" />
            </Link>
          )}
          {!isParent && (
            <Link href="/health/psych" className={card} style={surface}>
              <Brain size={20} className="shrink-0" style={{ color: '#0E7490' }} />
              <span className="flex-1 text-sm font-medium">{t('hl.h_psych_card')}</span>
              <ChevronRight size={16} className="text-gray-400" />
            </Link>
          )}
        </div>

        {!studentId ? (
          <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={surface}>{t('grades.54')}</div>
        ) : (
          <CertUpload studentId={studentId} isParent={isParent} certs={certs} />
        )}

        {(benefits.length > 0 || support.length > 0) && (
          <section className="space-y-3 rounded-xl border p-5" style={surface}>
            <h2 className="flex items-center gap-2 font-semibold"><HandHeart size={18} style={{ color: '#15803D' }} /> {t(isParent ? 'hl.s_child' : 'hl.s_mine')}</h2>
            <div className="flex flex-wrap gap-2">
              {benefits.map((b) => (
                <span key={b.category} className="rounded-full px-3 py-1 text-xs font-medium" style={{ background: 'rgba(22,128,61,.1)', color: '#15803D' }}>
                  {t(`hl.b_${b.category}`)}{b.doc_until ? ` · ${fmtDate(b.doc_until)}` : ''}
                </span>
              ))}
            </div>
            {support.length > 0 && (
              <ul className="space-y-1 text-sm text-gray-600">
                {support.map((s, i) => (
                  <li key={i}>{fmtDate(s.given_on)} — {t(`hl.sk_${s.kind}`)}</li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </AppShell>
  )
}
