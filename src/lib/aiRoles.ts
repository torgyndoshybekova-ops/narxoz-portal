// Роли, которым открыт раздел «ИИ-учитель» (/ai). Доступ к данным всё равно режет RLS в базе.
export const AI_ROLES = ['student', 'teacher', 'admin', 'parent'] as const
export const canUseAi = (role: string | null | undefined) => !!role && (AI_ROLES as readonly string[]).includes(role)
