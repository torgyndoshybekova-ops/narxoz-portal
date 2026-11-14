import { aiRoleAllowed } from '@/lib/aiRoles'
import { aiConfigured, aiReachable } from '@/lib/ai'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

// Есть ли у сервера портала выход к Google Gemini. Без интернета (офлайн-режим в локальной сети)
// ИИ-учитель недоступен, а остальной портал работает.
export async function GET() {
  // только для вошедших (статус нужен странице ИИ-помощника)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'auth' }, { status: 401 })
  if (!(await aiRoleAllowed(supabase, user.id))) return Response.json({ error: 'forbidden' }, { status: 403 })
  const configured = aiConfigured()
  const online = configured ? await aiReachable() : false
  return Response.json({ configured, online }, { headers: { 'Cache-Control': 'no-store' } })
}
