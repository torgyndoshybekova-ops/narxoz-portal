import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import TechQueue from './TechQueue'
import { one, type One } from '@/lib/health'
import type { TechTicket } from '@/lib/tech'

// IT-техник: очередь заявок — обновляется сама, срочные сверху
export default async function TechQueuePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['tech', 'admin'].includes(profile.role)) redirect('/dashboard')

  const { data } = await supabase
    .from('tech_tickets')
    .select('id, room, kind, urgent, note, status, created_at, accepted_at, arrived_at, closed_at, outcome, rating, rating_note, equipment_id, photo_path, profiles!tech_tickets_created_by_fkey(full_name), groups(name), equipment(name)')
    .order('created_at', { ascending: false })
    .limit(80)
  type Raw = TechTicket & { photo_path: string | null; profiles: One<{ full_name: string | null }>; groups: One<{ name: string }>; equipment: One<{ name: string }> }
  const rows = (data || []) as unknown as Raw[]
  const paths = rows.map((r) => r.photo_path).filter((p): p is string => !!p)
  const { data: signed } = paths.length ? await supabase.storage.from('tech').createSignedUrls(paths, 900) : { data: [] }
  const urlOf = new Map((signed || []).map((s) => [s.path, s.signedUrl]))
  const tickets: TechTicket[] = rows.map(({ profiles, groups, equipment, photo_path, ...c }) => ({
    ...c,
    caller: one(profiles)?.full_name ?? null,
    group: one(groups)?.name ?? null,
    equipment: one(equipment)?.name ?? null,
    photo: photo_path ? urlOf.get(photo_path) ?? null : null,
  }))

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <TechQueue tickets={tickets} />
      </div>
    </AppShell>
  )
}
