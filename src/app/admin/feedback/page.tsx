import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { adminOnly } from '@/lib/adminOnly'
import { createClient } from '@/lib/supabase/server'
import { applied, done } from '@/lib/feedback'
import { cardStyle, inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { PageIntro, ROLE_TONE } from '@/components/adminUi'
import { getI18n } from '@/lib/i18n/server'
import { fmtDayMonth, fmtHM } from '@/lib/i18n/units'
import { Bug, Lightbulb, MessageCircle, ImageIcon } from 'lucide-react'
import { REPORT_STATUSES, RP_TONE, shortUA, type Report, type ReportStatus } from '@/lib/feedbackReports'
import type { Key } from '@/lib/i18n/dict'

const BACK = '/admin/feedback'
type Row = Report & { user_id: string; role: string | null; user_agent: string | null; app_version: string | null; screenshot_path: string | null; profiles: { full_name: string | null } | null }

// статус и ответ автору; автор получит уведомление (триггер feedback_notify в базе)
async function updateReport(formData: FormData) {
  'use server'
  await adminOnly()
  const id = String(formData.get('id') || '')
  const status = String(formData.get('status') || '') as ReportStatus
  if (!REPORT_STATUSES.includes(status)) return
  const note = String(formData.get('note') || '').trim().slice(0, 1000) || null
  const supabase = await createClient()
  const res = await supabase.from('feedback_reports').update({ status, admin_note: note }).eq('id', id).select('id')
  applied(BACK, res)
  revalidatePath(BACK)
  done(BACK, 'fb.saved', `rp-${id}`)
}

export default async function AdminFeedbackPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await adminOnly()
  const { t, lang } = await getI18n()
  const sp = await searchParams
  const filter = REPORT_STATUSES.includes(sp.s as ReportStatus) ? (sp.s as ReportStatus) : null
  const supabase = await createClient()

  let q = supabase
    .from('feedback_reports')
    .select('id, user_id, kind, message, page, status, admin_note, created_at, updated_at, role, user_agent, app_version, screenshot_path, profiles!feedback_reports_user_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(100)
  if (filter) q = q.eq('status', filter)
  const [{ data }, { count: newCount }] = await Promise.all([
    q,
    supabase.from('feedback_reports').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ])
  const rows = (data || []) as unknown as Row[]
  const paths = rows.map((r) => r.screenshot_path).filter((p): p is string => !!p)
  const { data: signed } = paths.length ? await supabase.storage.from('feedback').createSignedUrls(paths, 600) : { data: [] }
  const urlOf = new Map((signed || []).map((s) => [s.path, s.signedUrl]))
  const icon = { bug: Bug, idea: Lightbulb, other: MessageCircle }
  const tone = ROLE_TONE(t)

  return (
    <div className="max-w-3xl">
      <PageIntro icon={Bug} title={t('rp.adm_title')} hint={t('rp.adm_hint', { n: newCount ?? 0 })} />

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {[null, ...REPORT_STATUSES].map((s) => (
          <Link
            key={s ?? 'all'}
            href={s ? `${BACK}?s=${s}` : BACK}
            className="shrink-0 rounded-full border px-3 py-1.5 text-sm"
            style={filter === s ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)', background: 'var(--tint-red)' } : { borderColor: 'var(--color-border)' }}
          >
            {s ? t(`rp.s_${s}`) : t('rp.adm_all')}
          </Link>
        ))}
      </div>

      {!rows.length ? (
        <p className="rounded-xl border px-4 py-10 text-center text-sm text-gray-500" style={cardStyle}>{t('rp.empty')}</p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const Icon = icon[r.kind] ?? MessageCircle
            const shot = r.screenshot_path ? urlOf.get(r.screenshot_path) : null
            return (
              <div key={r.id} id={`rp-${r.id}`} className="rounded-xl border p-4" style={cardStyle}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                  <span className="flex items-center gap-1.5"><Icon size={14} /> {t(`rp.k_${r.kind}`)} · {fmtDayMonth(new Date(r.created_at), lang)}, {fmtHM(r.created_at)}</span>
                  <span className={`rounded-full px-2 py-0.5 font-semibold ${RP_TONE[r.status]}`}>{t(`rp.s_${r.status}`)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">{r.message}</p>
                <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-gray-500 sm:grid-cols-2">
                  <div>
                    <dt className="inline">{t('rp.adm_from')}: </dt>
                    <dd className="inline font-medium text-[var(--color-text)]">{r.profiles?.full_name || '—'}</dd>
                    {r.role && (
                      <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: tone[r.role]?.bg ?? 'var(--color-bg)', color: tone[r.role]?.fg }}>
                        {tone[r.role]?.label ?? t(`role.${r.role}` as Key)}
                      </span>
                    )}
                  </div>
                  <div><dt className="inline">{t('rp.adm_page')}: </dt><dd className="inline font-mono">{r.page || '—'}</dd></div>
                  <div><dt className="inline">{t('rp.adm_device')}: </dt><dd className="inline">{shortUA(r.user_agent)} · v{r.app_version || '?'}</dd></div>
                  {shot && (
                    <div>
                      <a href={shot} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--color-primary)' }}>
                        <ImageIcon size={13} /> {t('rp.adm_shot')}
                      </a>
                    </div>
                  )}
                </dl>
                <form action={updateReport} className="mt-3 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-start" style={{ borderColor: 'var(--color-border)' }}>
                  <input type="hidden" name="id" value={r.id} />
                  <select name="status" defaultValue={r.status} className={inputClass + ' min-h-[40px] sm:w-40'} style={inputStyle}>
                    {REPORT_STATUSES.map((s) => <option key={s} value={s}>{t(`rp.s_${s}`)}</option>)}
                  </select>
                  <input name="note" defaultValue={r.admin_note ?? ''} maxLength={1000} placeholder={t('rp.adm_note_ph')} className={inputClass + ' min-h-[40px] flex-1'} style={inputStyle} />
                  <button className={buttonClass + ' min-h-[40px]'} style={buttonStyle}>{t('rp.adm_save')}</button>
                </form>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
