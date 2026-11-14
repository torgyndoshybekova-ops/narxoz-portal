import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

// Выход — только запросом с нашего же сайта: чужая страница не может разлогинить пользователя скрытой формой.
function sameSite(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.get('origin')
  if (!origin) return true
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export async function POST(req: Request) {
  if (!sameSite(req)) return new Response('Forbidden', { status: 403 })
  const supabase = await createClient()
  await supabase.auth.signOut()
  // служебные cookie портала (кэш проверки 2FA, отметка серии) — следующему на этом компьютере не нужны
  const jar = await cookies()
  for (const k of ['mfa_req', 'streak_checked', 'streak_new']) jar.delete(k)
  redirect('/login')
}
