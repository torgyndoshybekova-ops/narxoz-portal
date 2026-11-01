import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import ManageView from './ManageView'
import type { CanteenItem, CanteenSettings } from '@/lib/canteen'

// Управление меню: наличие в один тап, цены, новые блюда, часы работы и оплата.
export default async function CanteenManagePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['canteen', 'admin'].includes(profile.role)) redirect('/canteen')

  const [{ data: items }, { data: settings }] = await Promise.all([
    supabase.from('canteen_items').select('id, name, description, category, price, portion, emoji, status, on_menu, popular, sort, updated_at').order('sort').order('name'),
    supabase.from('canteen_settings').select('open_time, close_time, days, mode, pay_cash, pay_card, pay_qr, pay_note, location, announcement').eq('id', 1).maybeSingle(),
  ])

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <ManageView initialItems={(items || []) as CanteenItem[]} initialSettings={(settings as CanteenSettings) ?? null} />
    </AppShell>
  )
}
