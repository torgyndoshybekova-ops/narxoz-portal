import { issueChallenge } from '@/lib/human'

// Задачка для невидимой проверки «не бот» (см. src/lib/human.ts). Без входа, без базы.
export const dynamic = 'force-dynamic'

export async function GET() {
  return Response.json(issueChallenge(), { headers: { 'Cache-Control': 'no-store' } })
}
