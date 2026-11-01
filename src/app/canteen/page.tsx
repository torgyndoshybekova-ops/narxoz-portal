import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import CanteenView from './CanteenView'
import type { CanteenItem, CanteenSettings } from '@/lib/canteen'

// Столовая: что есть сегодня, сколько стоит, когда работает и как оплатить.
export default async function CanteenPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const [{ data: items }, { data: settings }] = await Promise.all([
    supabase.from('canteen_items').select('id, name, description, category, price, portion, emoji, status, on_menu, popular, sort, updated_at').eq('on_menu', true).order('sort').order('name'),
    supabase.from('canteen_settings').select('open_time, close_time, days, mode, pay_cash, pay_card, pay_qr, pay_note, location, announcement').eq('id', 1).maybeSingle(),
  ])

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <CanteenView
        initialItems={(items || []) as CanteenItem[]}
        settings={(settings as CanteenSettings) ?? null}
        canManage={['canteen', 'admin'].includes(profile.role)}
      />
    </AppShell>
  )
}
