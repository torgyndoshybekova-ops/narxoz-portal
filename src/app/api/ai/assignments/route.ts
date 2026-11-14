import { sameSite, crossSiteResponse } from '@/lib/sameSite'
import { createClient } from '@/lib/supabase/server'
import { publicDbMessage } from '@/lib/dbError'

export const runtime = 'nodejs'
const clip = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n)

// Задание группе: «пройдите ИИ-урок по теме». Права проверяет RLS (преподаватель этой группы или админ).
export async function POST(req: Request) {
  if (!sameSite(req)) return crossSiteResponse() // только с нашего сайта
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!['teacher', 'admin'].includes(me?.role ?? '')) return Response.json({ error: 'forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  const group_id = typeof b?.group_id === 'string' ? b.group_id : ''
  const subject = clip(b?.subject, 100)
  const topic = clip(b?.topic, 200)
  const note = clip(b?.note, 500) || null
  const dueRaw = typeof b?.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.due_date) ? b.due_date : null
  // настоящая календарная дата: «2026-02-31» превратилась бы в NaN и прошла проверку
  if (dueRaw && new Date(`${dueRaw}T00:00:00Z`).toISOString().slice(0, 10) !== dueRaw) return Response.json({ error: 'bad_request' }, { status: 400 })
  const due = dueRaw ? `${dueRaw}T23:59:00+05:00` : null
  if (!group_id || !subject || !topic) return Response.json({ error: 'bad_request' }, { status: 400 })
  if (due && new Date(due).getTime() < Date.now()) return Response.json({ error: 'past_date' }, { status: 400 })
  const { data, error } = await supabase
    .from('ai_assignments')
    .insert({ teacher_id: user.id, group_id, subject, topic, note, due_at: due })
    .select('id')
    .single()
  if (error) return Response.json({ error: 'db', message: publicDbMessage(error.message) }, { status: 400 })
  return Response.json({ id: data.id })
}

export async function DELETE(req: Request) {
  if (!sameSite(req)) return crossSiteResponse() // только с нашего сайта
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return Response.json({ error: 'bad_request' }, { status: 400 })
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!me || !['teacher', 'admin'].includes(me.role)) return Response.json({ error: 'forbidden' }, { status: 403 })
  const { data, error } = await supabase.from('ai_assignments').delete().eq('id', id).select('id')
  if (error) return Response.json({ error: 'db', message: publicDbMessage(error.message) }, { status: 400 })
  if (!data?.length) return Response.json({ error: 'not_found' }, { status: 404 }) // чужое или уже удалено
  return Response.json({ ok: true })
}
