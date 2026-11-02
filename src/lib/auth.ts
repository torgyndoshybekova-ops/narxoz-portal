import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// Пускает администратора и перечисленные роли (их права на запись ограничены в RLS)
export async function requireAdmin(allow: string[] = []) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin' && !allow.includes(profile?.role ?? '')) redirect('/dashboard')
  return user
}
