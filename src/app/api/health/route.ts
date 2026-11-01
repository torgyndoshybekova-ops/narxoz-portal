// Проверка связи с порталом (используется OfflineGuard). Без обращения к базе — отвечает мгновенно.
export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json({ ok: true, t: Date.now() }, { headers: { 'Cache-Control': 'no-store' } })
}
