import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

/** Разделы админ-панели, которые не относятся к учебной части: завуча перенаправляем в расписание. */
export async function adminOnly() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (data?.role !== 'admin') redirect('/admin/schedule')
}
