'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LifeBuoy, Plus, AlertTriangle, ChevronRight, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'

export type CaseItem = {
  id: string; student_id: string; reason: string; status: 'open' | 'closed'; result: string | null; created_at: string; closed_at: string | null
  name: string; group: string | null; actions: number; last: string | null
}
export type Suggestion = { id: string; name: string | null; group: string | null; avg: number | null; att: number | null; absences: number; debts: number; score: number }
export type StudentOpt = { id: string; name: string; group: string | null }

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'

export default function CasesView({ cases, students, suggestions, isTeacher, noGroup, preselect }: {
  cases: CaseItem[]; students: StudentOpt[]; suggestions: Suggestion[]; isTeacher: boolean; noGroup: boolean; preselect: string | null
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [tab, setTab] = useState<'open' | 'closed'>('open')
  const [form, setForm] = useState(!!preselect)
  const [studentId, setStudentId] = useState(preselect ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const list = useMemo(() => cases.filter((c) => c.status === tab), [cases, tab])
  const openCount = cases.filter((c) => c.status === 'open').length

  function riskReason(s: Suggestion) {
    const parts: string[] = []
    if (s.att !== null) parts.push(t('edu.cs_r_att', { v: s.att, n: s.absences }))
    if (s.avg !== null) parts.push(t('edu.cs_r_avg', { v: s.avg }))
    if (s.debts > 0) parts.push(t('edu.cs_r_debts', { n: s.debts }))
    return parts.join(', ')
  }

  async function create(sid: string, why: string) {
    setErr('')
    if (!sid) return setErr(t('edu.cs_pick'))
    if (why.trim().length < 3) return setErr(t('edu.cs_reason_short'))
    setBusy(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { data, error } = await supabase.from('support_cases').insert({ student_id: sid, opened_by: user?.id, reason: why.trim().slice(0, 1000) }).select('id').single()
    setBusy(false)
    if (error) return setErr(/support_cases_one_open|23505/.test(error.message + error.code) ? t('edu.cs_dup') : dbMsg(error.message, t))
    router.push(`/educator/cases/${data.id}`)
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><LifeBuoy size={14} /> {t('edu.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('edu.cs_title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">{isTeacher ? t('edu.cs_sub_teacher') : t('edu.cs_sub')}</p>
        </div>
        {!noGroup && (
          <button onClick={() => setForm((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white" style={{ background: RED }}>
            <Plus size={16} /> {t('edu.cs_new')}
          </button>
        )}
      </div>

      <p className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs text-gray-500" style={surface}>
        <ShieldCheck size={15} className="mt-px shrink-0" style={{ color: '#16a34a' }} /> {t('edu.cs_privacy')}
      </p>

      {noGroup && <p className="ai-warn ai-tone rounded-xl border px-4 py-3 text-sm">{t('edu.no_group')}</p>}

      {form && !noGroup && (
        <section className="ai-in space-y-3 rounded-2xl border p-4" style={surface}>
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputClass} style={inputStyle}>
            <option value="">{t('edu.cs_pick')}</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}{s.group ? ` · ${s.group}` : ''}</option>)}
          </select>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={3} placeholder={t('edu.cs_reason_ph')} className={inputClass} style={inputStyle} />
          {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-xs">{err}</p>}
          <button disabled={busy} onClick={() => create(studentId, reason)} className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}>{t('edu.cs_open')}</button>
        </section>
      )}

      {suggestions.length > 0 && (
        <section className="ai-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={17} style={{ color: '#dc2626' }} /> {t('edu.cs_suggest')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('edu.cs_suggest_hint')}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {suggestions.map((s) => (
              <div key={s.id} className="flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--color-border)' }}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.name || '—'} <span className="text-xs font-normal text-gray-500">· {s.group || '—'}</span></p>
                  {/* причина — в 2 строки, без обрезки посередине (на телефоне длинная строка растягивала страницу) */}
                  <p className="line-clamp-2 text-[11px] leading-snug text-gray-500">{riskReason(s)}</p>
                </div>
                <button disabled={busy} onClick={() => create(s.id, t('edu.cs_auto_reason', { why: riskReason(s) }))}
                  className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>{t('edu.cs_open_short')}</button>
              </div>
            ))}
          </div>
          {err && !form && <p className="ai-bad ai-tone mt-2 rounded-lg border px-3 py-2 text-xs">{err}</p>}
        </section>
      )}

      <div className="flex gap-2">
        {(['open', 'closed'] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className="rounded-full px-4 py-1.5 text-sm font-medium"
            style={tab === k ? { background: RED, color: '#fff' } : { border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
            {k === 'open' ? t('edu.cs_tab_open', { n: openCount }) : t('edu.cs_tab_closed', { n: cases.length - openCount })}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {list.map((c, i) => (
          <Link key={c.id} href={`/educator/cases/${c.id}`} className="chat-row ai-in flex items-center gap-3 rounded-2xl border px-4 py-3" style={{ ...surface, animationDelay: `${i * 0.03}s` }}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{c.name} <span className="text-sm font-normal text-gray-500">· {c.group || '—'}</span></p>
              <p className="truncate text-sm text-gray-500">{c.status === 'closed' && c.result ? c.result : c.reason}</p>
              <p className="mt-0.5 text-[11px] text-gray-400">
                {t('edu.cs_opened', { d: fmtDM(c.created_at) })} · {t('edu.cs_actions', { n: c.actions })}{c.last ? ` · ${t('edu.cs_last', { d: fmtDM(c.last + 'T12:00:00+05:00') })}` : ''}
              </p>
            </div>
            {c.status === 'closed' ? <CheckCircle2 size={18} className="shrink-0" style={{ color: '#16a34a' }} /> : <ChevronRight size={18} className="shrink-0 text-gray-400" />}
          </Link>
        ))}
        {list.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{tab === 'open' ? t('edu.cs_empty_open') : t('edu.cs_empty_closed')}</p>}
      </div>
    </div>
  )
}
