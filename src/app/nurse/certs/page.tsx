import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CertReview from './CertReview'
import { one, type Cert, type One } from '@/lib/health'

// Медпункт: справки на проверку. Одобрение делает пропуски за эти дни «по уважительной причине»
export default async function NurseCertsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['nurse', 'admin'].includes(profile.role)) redirect('/dashboard')

  const { data } = await supabase
    .from('med_certificates')
    .select('id, student_id, date_from, date_to, file_name, note, status, review_note, excused_count, created_at, storage_path, profiles!med_certificates_student_id_fkey(full_name, groups!profiles_group_id_fkey(name))')
    .order('created_at', { ascending: false })
    .limit(80)
  type Row = Cert & { storage_path: string; profiles: One<{ full_name: string | null; groups: One<{ name: string }> }> }
  const rows = (data || []) as unknown as Row[]
  // ссылки на файлы — временные (10 минут), бакет закрытый
  const paths = rows.filter((r) => r.status === 'pending').map((r) => r.storage_path)
  const { data: signed } = paths.length ? await supabase.storage.from('medical').createSignedUrls(paths, 600) : { data: [] }
  const urlOf = new Map((signed || []).map((s) => [s.path, s.signedUrl]))
  // журнал действий: открыт доступ к медсправкам (ссылки на файлы выданы на 10 минут)
  if (paths.length) {
    await createAdminClient().rpc('audit_event_server', {
      p_actor: user.id, p_action: 'VIEW', p_table: 'med_certificates', p_row: null,
      p_details: { count: paths.length, students: [...new Set(rows.filter((r) => r.status === 'pending').map((r) => r.student_id))].slice(0, 80) },
    })
  }
  const certs: Cert[] = rows.map(({ profiles, storage_path, ...c }) => {
    const p = one(profiles)
    return { ...c, url: urlOf.get(storage_path) ?? null, student: p?.full_name ?? null, group: one(p?.groups ?? null)?.name ?? null }
  })

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <CertReview certs={certs} />
      </div>
    </AppShell>
  )
}
