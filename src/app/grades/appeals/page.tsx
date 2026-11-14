import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { cardStyle, inputClass, inputStyle } from '@/components/adminStyles'
import { gradeStyle } from '@/lib/thesis'
import { getI18n } from '@/lib/i18n/server'
import { fmtDateTime } from '@/lib/guardTime'
import { isNonAcademic } from '@/lib/academicRoles'
import { done, failed, applied } from '@/lib/feedback'
import { requireActionRole } from '@/lib/actionRole'
import { MessageSquareWarning, CheckCircle2, Clock3, CircleCheck } from 'lucide-react'

// Вопросы и апелляции по оценкам. Кто что видит и может — решает база (grade_appeals, миграция 20261114000001):
// студент/родитель спрашивает о своей оценке, отвечает поставивший её преподаватель (или завуч/админ),
// студент закрывает. Уведомления — триггером, в портал, Telegram и Web Push.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PATH = '/grades/appeals'

// понятный текст вместо технического ответа базы о повторном обращении
const dupFix = (m: string) => (/grade_appeals_open|duplicate key/i.test(m) ? 'По этой оценке уже есть открытое обращение' : m)

async function createAppeal(formData: FormData) {
  'use server'
  const supabase = await createClient()
  await requireActionRole(supabase, PATH, ['student', 'parent'])
  const grade = String(formData.get('grade_id') || '')
  const sub = String(formData.get('submission_id') || '')
  const kind = formData.get('kind') === 'appeal' ? 'appeal' : 'question'
  const message = String(formData.get('message') || '').trim().slice(0, 2000)
  if ((!UUID.test(grade) && !UUID.test(sub)) || message.length < 5) failed(PATH, 'fb.error')
  const { data, error } = await supabase
    .from('grade_appeals')
    .insert({ grade_id: UUID.test(grade) ? grade : null, submission_id: UUID.test(sub) ? sub : null, kind, message })
    .select('id')
    .single()
  if (error || !data) failed(PATH, dupFix(error?.message ?? ''))
  revalidatePath(PATH)
  done(`${PATH}?id=${data.id}`, 'ap.sent', `ap-${data.id}`)
}

async function replyAppeal(formData: FormData) {
  'use server'
  const supabase = await createClient()
  await requireActionRole(supabase, PATH, ['teacher', 'admin', 'deputy'])
  const id = String(formData.get('id') || '')
  const reply = String(formData.get('reply') || '').trim().slice(0, 2000)
  if (!UUID.test(id) || !reply) failed(PATH, 'fb.error')
  applied(PATH, await supabase.from('grade_appeals').update({ reply }).eq('id', id).select('id'))
  revalidatePath(PATH)
  done(`${PATH}?id=${id}`, 'ap.replied', `ap-${id}`)
}

async function closeAppeal(formData: FormData) {
  'use server'
  const supabase = await createClient()
  await requireActionRole(supabase, PATH, ['student', 'parent'])
  const id = String(formData.get('id') || '')
  if (!UUID.test(id)) failed(PATH, 'fb.error')
  applied(PATH, await supabase.from('grade_appeals').update({ status: 'closed' }).eq('id', id).select('id'))
  revalidatePath(PATH)
  done(PATH, 'ap.closed_ok')
}

type Appeal = {
  id: string; student_id: string; teacher_id: string | null; kind: 'question' | 'appeal'; message: string
  status: 'open' | 'answered' | 'closed'; reply: string | null; replied_at: string | null; created_at: string
  grade_value: number | null; grade_date: string | null; title: string | null; submission_id: string | null
  subjects: { name: string } | { name: string }[] | null
  student: { full_name: string | null } | { full_name: string | null }[] | null
  teacher: { full_name: string | null } | { full_name: string | null }[] | null
}
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] ?? null : x)

export default async function AppealsPage({ searchParams }: { searchParams: Promise<{ id?: string; grade?: string; sub?: string; f?: string }> }) {
  const { t, lang } = await getI18n()
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard')
  const role: string = profile.role
  const asker = role === 'student' || role === 'parent'
  const responder = ['teacher', 'admin', 'deputy'].includes(role)
  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  // ---- форма нового обращения (?grade= или ?sub=) ----
  let draft: { grade_id?: string; submission_id?: string; subject: string; value: number | null; date: string | null; title: string | null } | null = null
  if (asker && sp.grade && UUID.test(sp.grade)) {
    const { data: g } = await supabase.from('grades').select('id, value, lesson_date, subjects(name)').eq('id', sp.grade).maybeSingle()
    if (g) draft = { grade_id: g.id, subject: one(g.subjects as unknown as { name: string } | { name: string }[] | null)?.name ?? '—', value: Number(g.value), date: g.lesson_date, title: null }
  } else if (asker && sp.sub && UUID.test(sp.sub)) {
    const { data: s } = await supabase.from('homework_submissions').select('id, grade, graded_at, homework(title, subjects(name))').eq('id', sp.sub).maybeSingle()
    const hw = one((s?.homework ?? null) as unknown as { title: string; subjects: { name: string } | { name: string }[] | null } | null)
    if (s) draft = { submission_id: s.id, subject: one(hw?.subjects ?? null)?.name ?? '—', value: s.grade, date: s.graded_at?.slice(0, 10) ?? null, title: hw?.title ?? null }
  }

  let q = supabase
    .from('grade_appeals')
    .select('*, subjects(name), student:profiles!grade_appeals_student_id_fkey(full_name), teacher:profiles!grade_appeals_teacher_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(100)
  if (sp.f === 'open') q = q.eq('status', 'open')
  const { data: rows } = await q
  const list = (rows ?? []) as Appeal[]
  const openCount = list.filter((a) => a.status === 'open').length

  const fmtD = (d: string) => new Date(d + 'T12:00:00+05:00').toLocaleDateString(lang === 'kk' ? 'kk-KZ' : lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short' })
  const STATUS = {
    open: { label: t('ap.s_open'), color: '#B45309', icon: Clock3 },
    answered: { label: t('ap.s_answered'), color: '#15803D', icon: CheckCircle2 },
    closed: { label: t('ap.s_closed'), color: '#6b7280', icon: CircleCheck },
  } as const
  const area = `${inputClass} min-h-[90px]`

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>
            <MessageSquareWarning size={22} />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t('ap.title')}</h1>
            <p className="text-sm text-gray-500">{responder ? t('ap.hint_teacher') : t('ap.hint')}</p>
          </div>
        </div>

        {sp.grade || sp.sub ? (
          draft ? (
            <form action={createAppeal} className="mb-5 space-y-3 rounded-xl border p-4 sm:p-5" style={cardStyle}>
              <h2 className="font-semibold">{t('ap.new')}</h2>
              <div className="flex items-center gap-3 rounded-lg p-3 text-sm" style={{ background: 'var(--color-bg)' }}>
                {draft.value !== null && <span className="rounded-md px-2 py-0.5 font-bold" style={gradeStyle(draft.value)}>{draft.value}</span>}
                <span className="min-w-0">
                  <span className="block font-medium">{draft.subject}</span>
                  <span className="text-xs text-gray-500">{draft.title ? `${t('ap.hw')}: ${draft.title}` : t('ap.grade')}{draft.date ? ` · ${fmtD(draft.date)}` : ''}</span>
                </span>
              </div>
              {draft.grade_id && <input type="hidden" name="grade_id" value={draft.grade_id} />}
              {draft.submission_id && <input type="hidden" name="submission_id" value={draft.submission_id} />}
              <fieldset className="flex flex-wrap gap-3 text-sm">
                <legend className="mb-1 text-xs text-gray-500">{t('ap.kind')}</legend>
                <label className="flex items-center gap-1.5"><input type="radio" name="kind" value="question" defaultChecked /> {t('ap.k_question')}</label>
                <label className="flex items-center gap-1.5"><input type="radio" name="kind" value="appeal" /> {t('ap.k_appeal')}</label>
              </fieldset>
              <label className="block text-xs text-gray-500">{t('ap.message')}
                <textarea name="message" required minLength={5} maxLength={2000} placeholder={t('ap.message_ph')} className={`${area} mt-1`} style={inputStyle} />
              </label>
              <div className="flex gap-2">
                <button className="rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('ap.send')}</button>
                <Link href={PATH} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('ap.cancel')}</Link>
              </div>
            </form>
          ) : (
            <p className="mb-5 rounded-xl border p-4 text-sm text-gray-500" style={cardStyle}>{t('ap.not_found')}</p>
          )
        ) : null}

        <div className="mb-3 flex gap-1.5">
          {[{ k: '', l: t('ap.f_all') }, { k: 'open', l: `${t('ap.f_open')}${openCount && sp.f !== 'open' ? ` · ${openCount}` : ''}` }].map((f) => (
            <Link key={f.k} href={f.k ? `${PATH}?f=${f.k}` : PATH} className="rounded-full border px-3 py-1 text-xs font-medium"
              style={(sp.f ?? '') === f.k ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
              {f.l}
            </Link>
          ))}
        </div>

        {list.length === 0 ? (
          <div className="rounded-xl border p-6 text-center" style={cardStyle}>
            <p className="text-sm font-medium">{t('ap.none')}</p>
            {asker && <p className="mt-1 text-xs text-gray-500">{t('ap.none_hint')}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((a) => {
              const st = STATUS[a.status]
              const Icon = st.icon
              const mineToAnswer = responder && (a.teacher_id === user.id || role !== 'teacher')
              return (
                <article key={a.id} id={`ap-${a.id}`} className="rounded-xl border p-4" style={{ ...cardStyle, ...(sp.id === a.id ? { borderColor: 'var(--color-primary)' } : {}) }}>
                  <div className="flex flex-wrap items-start gap-3">
                    {a.grade_value !== null && <span className="rounded-md px-2 py-0.5 text-sm font-bold" style={gradeStyle(Number(a.grade_value))}>{Number(a.grade_value)}</span>}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {one(a.subjects)?.name ?? '—'}
                        {a.kind === 'appeal' && <span className="ml-2 rounded px-1.5 py-0.5 align-middle text-[10px] font-semibold" style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}>{t('ap.k_appeal_short')}</span>}
                      </p>
                      <p className="text-xs text-gray-500">
                        {a.title ? `${t('ap.hw')}: ${a.title}` : t('ap.grade')}{a.grade_date ? ` · ${fmtD(a.grade_date)}` : ''}
                        {responder || role === 'parent' ? ` · ${t('ap.student')}: ${one(a.student)?.full_name ?? '—'}` : ''}
                        {!responder ? ` · ${t('ap.teacher')}: ${one(a.teacher)?.full_name ?? '—'}` : ''}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: st.color }}><Icon size={13} /> {st.label}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm">{a.message}</p>
                  <p className="mt-1 text-[11px] text-gray-400">{fmtDateTime(a.created_at, lang)}</p>

                  {a.reply && (
                    <div className="mt-3 rounded-lg p-3 text-sm" style={{ background: 'var(--color-bg)' }}>
                      <p className="mb-0.5 text-xs font-semibold text-gray-500">{t('ap.reply')} · {one(a.teacher)?.full_name ?? ''}{a.replied_at ? ` · ${fmtDateTime(a.replied_at, lang)}` : ''}</p>
                      <p className="whitespace-pre-line">{a.reply}</p>
                    </div>
                  )}

                  {mineToAnswer && a.status !== 'closed' && (
                    <form action={replyAppeal} className="mt-3 space-y-2">
                      <input type="hidden" name="id" value={a.id} />
                      <textarea name="reply" required maxLength={2000} defaultValue={a.reply ?? ''} placeholder={t('ap.reply_ph')} className={area} style={inputStyle} />
                      <button className="rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('ap.reply_send')}</button>
                    </form>
                  )}
                  {asker && a.status !== 'closed' && (
                    <form action={closeAppeal} className="mt-3">
                      <input type="hidden" name="id" value={a.id} />
                      <button className="rounded-lg border px-3 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('ap.close')}</button>
                    </form>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
