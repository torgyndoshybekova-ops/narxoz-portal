import { redirect } from 'next/navigation'
import { failed } from '@/lib/feedback'
import type { createClient } from '@/lib/supabase/server'

type Client = Awaited<ReturnType<typeof createClient>>

// Серверное действие — это открытая точка входа: проверяем роль ещё до базы,
// чтобы ошибка в политике RLS не открыла действие посторонним.
export async function requireActionRole(supabase: Client, path: string, roles: string[]) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!data || !roles.includes(data.role)) failed(path, 'dberr.no_rights')
  return user
}
