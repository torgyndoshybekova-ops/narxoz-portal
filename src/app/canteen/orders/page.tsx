import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import OrdersBoard, { type BoardOrder } from './OrdersBoard'
import { ORDER_COLS } from '@/lib/canteen'

// Доска предзаказов: новые → готовятся → готовы → выданы. Обновляется сама.
export default async function CanteenOrdersPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['canteen', 'admin'].includes(profile.role)) redirect('/canteen')
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' })
  const { data } = await supabase
    .from('canteen_orders')
    .select(`${ORDER_COLS}, profiles!canteen_orders_user_id_fkey(full_name)`)
    .eq('day', today)
    .order('pickup_at')
  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <OrdersBoard initial={(data || []) as unknown as BoardOrder[]} />
    </AppShell>
  )
}
