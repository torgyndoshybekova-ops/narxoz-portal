'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { NotebookPen, CheckCircle2, Clock, CalendarClock, Plus, Star, LifeBuoy, ChevronRight, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { notifyError } from '@/lib/notify'
import { inputClass, inputStyle } from '@/components/adminStyles'

type Hour = { id: string; topic_id: string | null; group_id: string; held_on: string; title: string; attended: number | null; report: string | null }
export type GroupData = {
  id: string; name: string; hours: Hour[]
  students: { id: string; name: string; points: number; events: number; caseId: string | null }[]
}
type Topic = { id: string; title: string; description: string | null; planned_on: string }

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const d12 = (d: string) => fmtDM(d + 'T12:00:00+05:00')

function ReportForm({ groupId, topic, onDone }: { groupId: string; topic: Topic | null; onDone: () => void }) {
  const { t } = useI18n()
  const [title, setTitle] = useState(topic?.title ?? '')
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }))
  const [attended, setAttended] = useState('')
  const [report, setReport] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setErr('')
    if (title.trim().length < 2) return setErr(t('edu.cp_fill'))
    setBusy(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.from('curator_hours').insert({
      group_id: groupId, topic_id: topic?.id ?? null, curator_id: user?.id, held_on: date,
      title: title.trim().slice(0, 200), attended: attended === '' || !Number.isFinite(Number(attended)) ? null : Math.max(0, Math.min(100, Math.round(Number(attended)))), report: report.trim().slice(0, 2000) || null,
    })
    setBusy(false)
    if (error) return setErr(/curator_hours_topic_group|23505/.test(error.message + error.code) ? t('edu.cu_dup') : dbMsg(error.message, t))
    onDone()
  }

  return (
    <div className="ai-in mt-2 space-y-2 rounded-xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
      {!topic && <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={t('edu.cu_title_ph')} className={inputClass} style={inputStyle} />}
      <div className="flex flex-wrap gap-2">
        <input type="date" value={date} max={new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' })} onChange={(e) => setDate(e.target.value)} className="rounded-md border px-2.5 py-2 text-sm" style={inputStyle} aria-label={t('edu.cp_date')} />
        <input type="number" min={0} max={100} value={attended} onChange={(e) => setAttended(e.target.value)} placeholder={t('edu.cu_att_ph')} className="w-32 rounded-md border px-2.5 py-2 text-sm" style={inputStyle} />
      </div>
      <textarea value={report} onChange={(e) => setReport(e.target.value)} rows={3} maxLength={2000} placeholder={t('edu.cu_report_ph')} className={inputClass} style={inputStyle} />
      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-xs">{err}</p>}
      <button disabled={busy} onClick={save} className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}>{t('edu.cu_save')}</button>
    </div>
  )
}

export default function CuratorHome({ groups, topics }: { groups: GroupData[]; topics: Topic[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [form, setForm] = useState<string | null>(null) // `${groupId}:${topicId|free}`
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }))

  async function delHour(id: string) {
    const supabase = createClient()
    const { data, error } = await supabase.from('curator_hours').delete().eq('id', id).select('id')
    if (error || !data?.length) notifyError(error ? dbMsg(error.message, t) : t('fb.not_applied'))
    router.refresh()
  }

  if (groups.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('edu.cu_title')}</h1>
        <p className="ai-warn ai-tone mt-4 rounded-xl border px-4 py-3 text-sm">{t('edu.no_group')}</p>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><NotebookPen size={14} /> {t('edu.cu_kicker')}</p>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('edu.cu_title')}</h1>
        <p className="mt-1 text-sm text-gray-500">{t('edu.cu_sub')}</p>
      </div>

      {groups.map((g) => {
        const byTopic = new Map(g.hours.filter((h) => h.topic_id).map((h) => [h.topic_id!, h]))
        const extra = g.hours.filter((h) => !h.topic_id)
        const due = topics.filter((tp) => tp.planned_on <= today)
        const doneDue = due.filter((tp) => byTopic.has(tp.id)).length
        return (
          <div key={g.id} className="space-y-4">
            <h2 className="font-display text-xl font-bold">{t('edu.cu_group', { g: g.name })} <span className="text-sm font-normal text-gray-500">· {t('edu.cu_progress', { done: doneDue, due: due.length })}</span></h2>

            <div className="grid gap-5 lg:grid-cols-5">
              {/* темы */}
              <section className="ai-in space-y-1.5 rounded-2xl border p-4 lg:col-span-3" style={surface}>
                <h3 className="mb-1 font-semibold">{t('edu.cu_topics')}</h3>
                {topics.map((tp) => {
                  const h = byTopic.get(tp.id)
                  const late = !h && tp.planned_on <= today
                  const key = `${g.id}:${tp.id}`
                  return (
                    <div key={tp.id} className="rounded-xl border px-3 py-2" style={{ borderColor: late ? '#fdba74' : 'var(--color-border)' }}>
                      <div className="flex items-center gap-2">
                        {h ? <CheckCircle2 size={16} style={{ color: '#16a34a' }} /> : late ? <Clock size={16} style={{ color: '#ea580c' }} /> : <CalendarClock size={16} className="text-gray-400" />}
                        <span className="min-w-0 flex-1 text-sm font-medium">{tp.title}</span>
                        <span className="shrink-0 text-xs text-gray-500">{h ? t('edu.cu_held', { d: d12(h.held_on) }) : d12(tp.planned_on)}</span>
                        {!h && (
                          <button onClick={() => setForm(form === key ? null : key)} className="shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>{t('edu.cu_report')}</button>
                        )}
                        {h && <button onClick={() => delHour(h.id)} aria-label={t('edu.remove')} className="shrink-0 opacity-40 hover:opacity-100"><Trash2 size={13} /></button>}
                      </div>
                      {tp.description && !h && <p className="mt-0.5 pl-6 text-xs text-gray-500">{tp.description}</p>}
                      {h?.report && <p className="mt-1 pl-6 text-xs text-gray-500">{h.report}</p>}
                      {form === key && <ReportForm groupId={g.id} topic={tp} onDone={() => { setForm(null); router.refresh() }} />}
                    </div>
                  )
                })}
                {topics.length === 0 && <p className="text-sm text-gray-400">{t('edu.cu_no_topics')}</p>}

                {extra.map((h) => (
                  <div key={h.id} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                    <CheckCircle2 size={16} style={{ color: '#16a34a' }} />
                    <span className="min-w-0 flex-1">{h.title} <span className="text-xs text-gray-500">({t('edu.cu_extra')})</span></span>
                    <span className="shrink-0 text-xs text-gray-500">{d12(h.held_on)}</span>
                    <button onClick={() => delHour(h.id)} aria-label={t('edu.remove')} className="shrink-0 opacity-40 hover:opacity-100"><Trash2 size={13} /></button>
                  </div>
                ))}
                <button onClick={() => setForm(form === `${g.id}:free` ? null : `${g.id}:free`)} className="mt-1 inline-flex items-center gap-1 text-sm font-medium" style={{ color: RED }}><Plus size={15} /> {t('edu.cu_add_free')}</button>
                {form === `${g.id}:free` && <ReportForm groupId={g.id} topic={null} onDone={() => { setForm(null); router.refresh() }} />}
              </section>

              {/* студенты */}
              <section className="ai-in rounded-2xl border p-4 lg:col-span-2" style={surface}>
                <h3 className="mb-1 font-semibold">{t('edu.cu_students')}</h3>
                <p className="mb-2 text-xs text-gray-500">{t('edu.cu_students_hint')}</p>
                <div className="space-y-1">
                  {[...g.students].sort((a, b) => b.points - a.points).map((s) => (
                    <div key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-black/5">
                      <Link href={`/u/${s.id}`} className="min-w-0 flex-1 truncate">{s.name}</Link>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold" style={{ color: '#d97706' }}><Star size={12} /> {s.points}</span>
                      {s.caseId ? (
                        <Link href={`/educator/cases/${s.caseId}`} title={t('edu.cu_case_open')} className="shrink-0" style={{ color: '#ea580c' }}><LifeBuoy size={15} /></Link>
                      ) : (
                        <Link href={`/educator/cases?student=${s.id}`} title={t('edu.cu_case_new')} className="shrink-0 opacity-30 hover:opacity-100"><LifeBuoy size={15} /></Link>
                      )}
                    </div>
                  ))}
                  {g.students.length === 0 && <p className="text-sm text-gray-400">{t('edu.cu_no_students')}</p>}
                </div>
                <Link href="/educator/cases" className="mt-3 inline-flex items-center gap-1 text-sm font-medium" style={{ color: RED }}>{t('edu.cu_all_cases')} <ChevronRight size={15} /></Link>
              </section>
            </div>
          </div>
        )
      })}
    </div>
  )
}
