import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AlertCenter from './AlertCenter'
import QuakePanel, { type QuakeEvent, type QuakeSettings } from './QuakePanel'
import { nowMs } from '@/lib/now'
import type { CheckinStatus, EmergencyAlert } from '@/lib/emergency'

// «Безопасность»: запуск тревоги (администрация, охрана), сводка отметок, группа куратора, памятки для всех
export default async function AlertPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const now = nowMs()
  const [{ data: alerts }, { count: homeroom }, { data: qs }, { data: qe }] = await Promise.all([
    supabase.from('emergency_alerts').select('id, kind, message, place, drill, status, created_at, resolved_at, resolved_note, source, updated_at').order('created_at', { ascending: false }).limit(12),
    supabase.from('groups').select('id', { count: 'exact', head: true }).eq('homeroom_teacher_id', user.id),
    supabase.from('quake_settings').select('enabled, lat, lon, near_km, near_mag, mid_km, mid_mag, far_km, far_mag, last_poll_at, last_ok_at').eq('id', 1).maybeSingle(),
    supabase.from('quake_events').select('id, source, mag, region, happened_at, distance_km, alerted').gte('happened_at', new Date(now - 7 * 86400000).toISOString()).order('happened_at', { ascending: false }).limit(10),
  ])
  const list = (alerts || []) as EmergencyAlert[]
  const active = list.find((a) => a.status === 'active') ?? null
  const { data: mine } = active
    ? await supabase.from('alert_checkins').select('status').eq('alert_id', active.id).eq('user_id', user.id).maybeSingle()
    : { data: null }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <AlertCenter
          role={profile.role}
          active={active}
          history={list.filter((a) => a.status === 'resolved')}
          myStatus={(mine?.status as CheckinStatus | undefined) ?? null}
          canRaise={['admin', 'director', 'deputy', 'guard'].includes(profile.role)}
          canSummary={['admin', 'director', 'deputy', 'guard', 'educator'].includes(profile.role)}
          isCurator={(homeroom ?? 0) > 0}
        />
        <div className="mt-6">
          <QuakePanel
            settings={(qs as QuakeSettings | null) ?? null}
            events={(qe || []) as QuakeEvent[]}
            canEdit={profile.role === 'admin'}
            canTest={['admin', 'director', 'deputy'].includes(profile.role)}
            now={now}
          />
        </div>
      </div>
    </AppShell>
  )
}
