import { createAdminClient } from '@/lib/supabase/admin'

// Проверка связи с порталом (используется OfflineGuard) — отвечает мгновенно, без базы.
// /api/health?db=1 дополнительно проверяет, доступна ли база (для мониторинга): 503, если нет.
export const dynamic = 'force-dynamic'
const H = { 'Cache-Control': 'no-store' }

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get('db') !== '1') return Response.json({ ok: true, t: Date.now() }, { headers: H })
  try {
    const { error } = await createAdminClient().from('grading_settings').select('id').limit(1)
    if (error) throw error
    // только да/нет — без времени ответа и подробностей
    return Response.json({ ok: true, db: true }, { headers: H })
  } catch {
    return Response.json({ ok: false, db: false }, { status: 503, headers: H })
  }
}
