import { sameSite } from '@/lib/sameSite'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export async function POST(req: Request) {
  if (!sameSite(req)) return new Response('Forbidden', { status: 403 })
  const supabase = await createClient()
  await supabase.auth.signOut()
  // служебные cookie портала (кэш проверки 2FA, отметка серии) — следующему на этом компьютере не нужны
  const jar = await cookies()
  for (const k of ['mfa_req', 'streak_checked', 'streak_new']) jar.delete(k)
  redirect('/login')
}
