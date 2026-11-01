import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// Кому какие разделы админ-панели доступны (права дополнительно закреплены в RLS).
const HOME: Record<string, string> = { deputy: '/admin/schedule', registrar: '/admin/invites' }

/** Пускает администратора и перечисленные роли; остальных отправляет в их раздел. */
export async function adminOnly(allow: string[] = []) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const role = data?.role ?? ''
  if (role !== 'admin' && !allow.includes(role)) redirect(HOME[role] ?? '/dashboard')
}
