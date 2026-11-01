import { aiConfigured, aiReachable } from '@/lib/ai'

export const dynamic = 'force-dynamic'

// Есть ли у сервера портала выход к Google Gemini. Без интернета (офлайн-режим в локальной сети)
// ИИ-учитель недоступен, а остальной портал работает.
export async function GET() {
  const configured = aiConfigured()
  const online = configured ? await aiReachable() : false
  return Response.json({ configured, online }, { headers: { 'Cache-Control': 'no-store' } })
}
