import type { createClient } from '@/lib/supabase/server'
// Роли, которым открыт раздел «ИИ-учитель» (/ai). Доступ к данным всё равно режет RLS в базе.
export const AI_ROLES = ['student', 'teacher', 'admin', 'parent'] as const
export const canUseAi = (role: string | null | undefined) => !!role && (AI_ROLES as readonly string[]).includes(role)

// для API-маршрутов ИИ: роль из профиля (страница /ai проверяет то же самое, но API вызывают и напрямую)
// generate = true — запрос тратит лимит нейросети (чат, новый урок): родителю в интерфейсе доступен только прогресс ребёнка
export async function aiRoleAllowed(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, generate = false) {
  const { data } = await supabase.from('profiles').select('role').eq('id', userId).single()
  const role = (data as { role?: string } | null)?.role
  return canUseAi(role) && !(generate && role === 'parent')
}
