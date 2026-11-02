'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { NotebookPen, Plus, Trash2, Download, CheckCircle2, AlertTriangle, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { downloadCsv } from '@/lib/csv'
import { inputClass, inputStyle } from '@/components/adminStyles'
import DateField from '@/components/DateField'
import { almatyToday } from '@/lib/dates'

export type Topic = { id: string; title: string; description: string | null; planned_on: string }
export type Control = {
  topics_due: number
  groups: { group_id: string; group: string; curator: string | null; curator_id: string | null; due: number; done: number; extra: number; missing: number; missing_titles: string[]; last: string | null }[]
}
export type Report = { id: string; date: string; title: string; attended: number | null; report: string | null; group: string; curator: string | null }

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const d12 = (d: string) => fmtDM(d + 'T12:00:00+05:00')

export default function CuratorPlanView({ topics, control, error, reports, canEdit }: { topics: Topic[]; control: Control | null; error: string | null; reports: Report[]; canEdit: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [desc, setDesc] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [openReport, setOpenReport] = useState<string | null>(null)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }))

  async function addTopic() {
    setErr('')
    if (title.trim().length < 2 || !date) return setErr(t('edu.cp_fill'))
    setBusy(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error: e } = await supabase.from('curator_topics').insert({ title: title.trim().slice(0, 200), planned_on: date, description: desc.trim().slice(0, 1000) || null, created_by: user?.id })
    setBusy(false)
    if (e) return setErr(dbMsg(e.message, t))
    setTitle('')
    setDesc('')
    setDate('')
    router.refresh()
  }

  async function delTopic(id: string) {
    const supabase = createClient()
    const { error: e } = await supabase.from('curator_topics').delete().eq('id', id)
    if (e) return setErr(dbMsg(e.message, t))
    router.refresh()
  }

  function exportControl() {
    if (!control) return
    downloadCsv('kuratorskie-chasy.csv', [
      [t('dir.c_group'), t('edu.cp_c_curator'), t('edu.cp_c_done'), t('edu.cp_c_due'), t('edu.cp_c_extra'), t('edu.cp_c_missing'), t('edu.cp_c_last')],
      ...control.groups.map((g) => [g.group, g.curator ?? '', g.done, g.due, g.extra, g.missing_titles.join('; '), g.last ?? '']),
    ])
  }

  const done = control ? control.groups.reduce((s, g) => s + g.done, 0) : 0
  const due = control ? control.groups.reduce((s, g) => s + g.due, 0) : 0

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><NotebookPen size={14} /> {t('edu.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('edu.cp_title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">{t('edu.cp_sub')}</p>
        </div>
        <button onClick={exportControl} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm" style={surface}><Download size={15} /> CSV</button>
      </div>

      {error && <p className="ai-bad ai-tone rounded-xl border px-4 py-3 text-sm">{t('dir.error')} ({error})</p>}

      <div className="grid gap-5 lg:grid-cols-5">
        {/* план */}
        <section className="ai-in space-y-3 rounded-2xl border p-4 lg:col-span-2" style={surface}>
          <h2 className="font-semibold">{t('edu.cp_plan', { n: topics.length })}</h2>
          {canEdit && (
            <div className="space-y-2 rounded-xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={t('edu.cp_topic_ph')} className={inputClass} style={inputStyle} />
              <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={1000} rows={2} placeholder={t('edu.cp_desc_ph')} className={inputClass} style={inputStyle} />
              <div className="flex items-center gap-2">
                <DateField min={almatyToday()} value={date} onChange={(e) => setDate(e.target.value)} className="rounded-md border px-2.5 py-2 text-sm" style={inputStyle} aria-label={t('edu.cp_date')} />
                <button disabled={busy} onClick={addTopic} className="ml-auto inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}><Plus size={15} /> {t('edu.cp_add')}</button>
              </div>
              {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-xs">{err}</p>}
            </div>
          )}
          <div className="space-y-1.5">
            {topics.map((tp) => {
              const past = tp.planned_on <= today
              return (
                <div key={tp.id} className="flex items-start gap-2 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)', opacity: past ? 1 : 0.8 }}>
                  <span className="mt-0.5 w-12 shrink-0 text-xs font-semibold" style={{ color: past ? RED : 'var(--color-ink)' }}>{d12(tp.planned_on)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{tp.title}</p>
                    {tp.description && <p className="text-xs text-gray-500">{tp.description}</p>}
                  </div>
                  {canEdit && <button onClick={() => delTopic(tp.id)} aria-label={t('edu.remove')} className="shrink-0 opacity-40 hover:opacity-100"><Trash2 size={14} /></button>}
                </div>
              )
            })}
            {topics.length === 0 && <p className="text-sm text-gray-400">{t('edu.cp_empty')}</p>}
          </div>
        </section>

        {/* контроль */}
        <section className="ai-in rounded-2xl border p-4 lg:col-span-3" style={surface}>
          <h2 className="mb-1 font-semibold">{t('edu.cp_control')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('edu.cp_control_hint', { done, due })}</p>
          <div className="space-y-2">
            {(control?.groups ?? []).map((g) => {
              const pct = g.due ? Math.round((g.done / g.due) * 100) : 100
              const ok = g.missing === 0
              return (
                <div key={g.group_id} className="rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--color-border)' }}>
                  <div className="flex items-center gap-2">
                    {ok ? <CheckCircle2 size={16} style={{ color: '#16a34a' }} /> : <AlertTriangle size={16} style={{ color: '#d97706' }} />}
                    <span className="font-semibold">{g.group}</span>
                    <span className="truncate text-xs text-gray-500">· {g.curator ?? t('edu.cp_no_curator')}</span>
                    <span className="ml-auto shrink-0 text-sm font-semibold">{g.done}/{g.due}{g.extra > 0 && <span className="ml-1 text-xs font-normal text-gray-500">+{g.extra}</span>}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ok ? '#16a34a' : '#d97706', transition: 'width .8s ease' }} />
                  </div>
                  {g.missing > 0 && <p className="mt-1 text-[11px] text-gray-500">{t('edu.cp_missing', { list: g.missing_titles.join(', ') })}</p>}
                  <p className="text-[11px] text-gray-400">{g.last ? t('edu.cp_last', { d: d12(g.last) }) : t('edu.cp_never')}</p>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* отчёты */}
      <section className="ai-in rounded-2xl border p-4" style={surface}>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><FileText size={17} style={{ color: RED }} /> {t('edu.cp_reports')}</h2>
        <div className="space-y-1.5">
          {reports.map((r) => (
            <button key={r.id} onClick={() => setOpenReport(openReport === r.id ? null : r.id)} className="block w-full rounded-xl border px-3 py-2 text-left" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex items-center gap-2 text-sm">
                <span className="w-12 shrink-0 text-xs text-gray-500">{d12(r.date)}</span>
                <span className="font-semibold">{r.group}</span>
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                {r.attended !== null && <span className="shrink-0 text-xs text-gray-500">{t('edu.cp_att', { n: r.attended })}</span>}
              </div>
              {openReport === r.id && (
                <p className="mt-1.5 whitespace-pre-wrap pl-14 text-sm text-gray-600">{r.report || '—'}{r.curator ? <span className="block pt-1 text-xs text-gray-400">{r.curator}</span> : null}</p>
              )}
            </button>
          ))}
          {reports.length === 0 && <p className="text-sm text-gray-400">{t('edu.cp_no_reports')}</p>}
        </div>
      </section>
    </div>
  )
}
