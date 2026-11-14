import { sameSite, crossSiteResponse } from '@/lib/sameSite'
import { publicDbMessage } from '@/lib/dbError'
import { createClient } from '@/lib/supabase/server'
import { getI18n } from '@/lib/i18n/server'
import { logAiError, MAX_OUT, aiReason, aiConfigured, aiText, LANG_NAME } from '@/lib/ai'

export const runtime = 'nodejs'
export const maxDuration = 60

// ИИ-отчёт для руководства: краткий анализ сводных показателей и рекомендации.
// В нейросеть уходят только агрегаты (средние, проценты, названия групп) — без персональных данных студентов.
export async function POST(req: Request) {
  if (!sameSite(req)) return crossSiteResponse() // только с нашего сайта
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!['director', 'admin', 'deputy', 'educator'].includes(me?.role ?? '')) return Response.json({ error: 'forbidden' }, { status: 403 })
  if (!aiConfigured()) return Response.json({ error: 'no_key' }, { status: 503 })

  const b = await req.json().catch(() => ({}))
  const days = [7, 30, 90].includes(Number(b?.days)) ? Number(b.days) : 30

  const { error: limitErr } = await supabase.from('ai_requests').insert({ user_id: user.id, kind: 'report' })
  if (limitErr) return Response.json({ error: 'limit', message: publicDbMessage(limitErr.message) }, { status: 429 })

  const { data: ov, error } = await supabase.rpc('director_overview', { p_days: days })
  if (error || !ov) return Response.json({ error: 'ai_failed' }, { status: 500 })

  // убираем имена студентов из зоны риска: в отчёт идут только количество и причины
  const o = ov as Record<string, unknown> & { risk?: { group: string; avg: number | null; att: number | null; debts: number }[]; teachers?: unknown[] }
  const summary = {
    period_days: days,
    totals: o.totals,
    kpi: o.kpi,
    targets: o.targets,
    benchmarks: o.benchmarks,
    groups: o.groups,
    subjects: o.subjects,
    weeks: o.weeks,
    activity: o.activity,
    at_risk_by_group: (o.risk ?? []).reduce<Record<string, number>>((acc, r) => ((acc[r.group || '—'] = (acc[r.group || '—'] ?? 0) + 1), acc), {}),
    teachers_count: Array.isArray(o.teachers) ? o.teachers.length : undefined,
  }

  const { lang } = await getI18n()
  const system = `Ты — аналитик колледжа Narxoz. Пишешь короткий управленческий отчёт для руководства (директор, завуч) на ${LANG_NAME[lang] ?? 'русском'} языке.
Шкала оценок 0–100. Посещаемость и сдача ДЗ — в процентах. Цели колледжа и внешние ориентиры даны в данных.
Структура (заголовки ##): «Главное» (3 пункта), «Что хорошо», «Где проблемы» (с конкретными группами и предметами и цифрами), «Сравнение с целями и ориентирами», «Что сделать в ближайшие 2 недели» (5 конкретных шагов с ответственными ролями: завуч, кураторы, преподаватели, воспитательная часть).
Пиши кратко, деловым языком, только по данным; если данных мало — так и скажи. Не выдумывай цифры. До 350 слов.`
  try {
    const text = await aiText(system, 'Данные за период (JSON):\n' + JSON.stringify(summary).slice(0, 12000), MAX_OUT.report)
    return Response.json({ text })
  } catch (e) {
    logAiError('[ai/report]', e)
    return Response.json({ error: 'ai_failed', reason: aiReason(e) }, { status: 502 })
  }
}
