'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Users, Trash2, Settings2, CheckCircle2, ClipboardCheck, Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { downloadCsv } from '@/lib/csv'
import { fmtDM } from '@/lib/i18n/units'
import { fmt, tone, KIND_COLOR, ASM_FORMATS, type Assessment, type AsmKind, type AsmFormat, type ReportRow, type Score, type GradingSettings } from '@/lib/vsk'
import { inputClass, inputStyle } from '@/components/adminStyles'
import DateField from '@/components/DateField'
import { almatyToday } from '@/lib/dates'

type Opt = { key: string; subject_id: string; group_id: string; subject: string; group: string; has_exam: boolean }
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const cell = 'w-14 rounded-md border px-1 py-1 text-center text-sm tabular-nums'

export default function TeacherVsk({ options, current, year, sem, assessments, scores, report, settings, canSettings }: {
  options: Opt[]; current: Opt | null; year: number; sem: 1 | 2; assessments: Assessment[]; scores: Score[]; report: ReportRow[]; settings: GradingSettings; canSettings: boolean
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [tab, setTab] = useState<1 | 2 | 'final'>(1)
  const [sc, setSc] = useState(scores)
  const [form, setForm] = useState(false)
  const [nw, setNw] = useState({ kind: 'srs' as AsmKind, title: '', due: '', team: false, description: '', format: '' as AsmFormat | '' })
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)
  const pass = settings?.pass_min ?? 50
  const works = useMemo(() => assessments.filter((a) => a.vsk === tab), [assessments, tab])
  const get = (a: string, s: string) => sc.find((x) => x.assessment_id === a && x.student_id === s)
  const href = (p: Record<string, string | number>) => `/grades/vsk?${new URLSearchParams({ ts: current?.key ?? '', sem: String(sem), y: String(year), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) })}`

  async function save(a: Assessment, studentId: string, patch: { value?: number | null; team?: number | null }) {
    setErr('')
    const prev = get(a.id, studentId)
    const row = { assessment_id: a.id, student_id: studentId, value: prev?.value ?? null, team: prev?.team ?? null, ...patch }
    setSc((xs) => [...xs.filter((x) => !(x.assessment_id === a.id && x.student_id === studentId)), { comment: prev?.comment ?? null, ...row }])
    const supabase = createClient()
    const { error } = await supabase.from('assessment_scores').upsert(row, { onConflict: 'assessment_id,student_id' })
    if (error) setErr(dbMsg(error.message, t))
    else router.refresh() // пересчитать ВСК
  }

  async function teamGrade(a: Assessment, team: number, value: number) {
    const members = sc.filter((x) => x.assessment_id === a.id && x.team === team).map((x) => x.student_id)
    for (const m of members) await save(a, m, { value })
  }

  async function addWork() {
    setErr('')
    if (!current || nw.title.trim().length < 2) return setErr(t('vs.fill'))
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.from('assessments').insert({
      subject_id: current.subject_id, group_id: current.group_id, teacher_id: user?.id, academic_year: year, semester: sem, vsk: tab === 'final' ? 1 : tab,
      kind: nw.kind, title: nw.title.trim().slice(0, 200), due_date: nw.due || null, team_work: nw.kind === 'sros' && nw.team, description: nw.description.trim().slice(0, 2000) || null,
      format: nw.kind === 'vsk' && nw.format ? nw.format : null,
    })
    if (error) return setErr(dbMsg(error.message, t))
    setNw({ kind: nw.kind, title: '', due: '', team: false, description: '', format: nw.format })
    setForm(false)
    router.refresh()
  }

  async function delWork(id: string) {
    const supabase = createClient()
    const { error } = await supabase.from('assessments').delete().eq('id', id)
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  async function saveExam(studentId: string, v: string) {
    if (!current) return
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const base = { student_id: studentId, subject_id: current.subject_id, group_id: current.group_id, academic_year: year, period_type: 'exam', period_number: sem }
    const { error } = v === ''
      ? await supabase.from('final_grades').delete().match(base)
      : await supabase.from('final_grades').upsert({ ...base, teacher_id: user?.id, value: Math.max(0, Math.min(100, Math.round(Number(v)))) }, { onConflict: 'student_id,subject_id,group_id,academic_year,period_type,period_number' })
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  async function commitFinals() {
    if (!current) return
    setErr('')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const rows = report.filter((r) => r.final !== null).map((r) => ({
      student_id: r.student_id, subject_id: current.subject_id, group_id: current.group_id, teacher_id: user?.id,
      academic_year: year, period_type: 'semester', period_number: sem, value: Math.round(Number(r.final)),
    }))
    if (!rows.length) return setErr(t('vs.nothing_final'))
    const { error } = await supabase.from('final_grades').upsert(rows, { onConflict: 'student_id,subject_id,group_id,academic_year,period_type,period_number' })
    if (error) return setErr(dbMsg(error.message, t))
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  function exportCsv() {
    if (!current) return
    downloadCsv(`vsk-${current.group}-${current.subject}.csv`, [
      [t('vs.c_student'), 'ВСК1', 'ВСК2', t('vs.admission'), t('vs.exam'), t('vs.final')],
      ...report.map((r) => [r.name, fmt(r.v1), fmt(r.v2), fmt(r.admission), r.exam ?? '', fmt(r.final)]),
    ])
  }

  if (!current) {
    return <div className="mx-auto max-w-3xl p-6"><h1 className="font-display text-2xl font-bold">{t('vs.title')}</h1><p className="mt-3 text-sm text-gray-500">{t('vs.no_subjects')}</p></div>
  }

  const part = (r: ReportRow, k: 'current' | 'srs' | 'sros' | 'ctrl') => (tab === 1 ? r[`v1_${k}`] : r[`v2_${k}`])
  const total = (r: ReportRow) => (tab === 1 ? r.v1 : r.v2)

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><ClipboardCheck size={14} /> {t('vs.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('vs.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('vs.weights', { a: settings.w_current, b: settings.w_srs, c: settings.w_sros, d: settings.w_vsk })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={current.key} onChange={(e) => router.push(href({ ts: e.target.value }))} className="rounded-full border px-3 py-1.5 text-sm" style={surface}>
            {options.map((o) => <option key={o.key} value={o.key}>{o.group} · {o.subject}</option>)}
          </select>
          <div className="flex rounded-full border p-1" style={surface}>
            {[1, 2].map((s) => <Link key={s} href={href({ sem: s })} className="rounded-full px-3 py-1 text-sm font-medium" style={s === sem ? { background: RED, color: '#fff' } : undefined}>{t('vs.sem', { n: s })}</Link>)}
          </div>
          {canSettings && <Link href="/grades/settings" className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm" style={surface}><Settings2 size={15} /> {t('vs.settings')}</Link>}
        </div>
      </div>

      <div className="flex gap-2">
        {([1, 2, 'final'] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className="rounded-full px-4 py-1.5 text-sm font-semibold"
            style={tab === k ? { background: RED, color: '#fff' } : { ...surface, border: '1px solid var(--color-border)' }}>
            {k === 'final' ? t('vs.tab_final') : `ВСК ${k}`}
          </button>
        ))}
      </div>

      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-sm">{err}</p>}

      {tab !== 'final' ? (
        <>
          {/* работы периода */}
          <div className="flex flex-wrap items-center gap-2">
            {works.map((a) => (
              <span key={a.id} className="vs-chip inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: KIND_COLOR[a.kind], color: KIND_COLOR[a.kind] }}>
                {t(`vs.k_${a.kind}` as Key)} · {a.title}{a.team_work ? ' 👥' : ''}{a.format ? ` · ${t(`vs.f_${a.format}` as Key)}` : ''}{a.due_date ? ` · ${fmtDM(a.due_date + 'T12:00:00+05:00')}` : ''}
                <button onClick={() => delWork(a.id)} aria-label={t('vs.delete')} className="opacity-50 hover:opacity-100"><Trash2 size={12} /></button>
              </span>
            ))}
            <button onClick={() => setForm((v) => !v)} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: RED }}><Plus size={14} /> {t('vs.add')}</button>
          </div>
          {form && (
            <div className="vs-in grid gap-2 rounded-2xl border p-3 sm:grid-cols-[auto_1fr_auto_auto]" style={surface}>
              <select value={nw.kind} onChange={(e) => setNw({ ...nw, kind: e.target.value as AsmKind })} className={inputClass} style={inputStyle}>
                {(['srs', 'sros', 'vsk'] as const).map((k) => <option key={k} value={k}>{t(`vs.k_${k}_full` as Key)}</option>)}
              </select>
              <input value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} maxLength={200} placeholder={t('vs.title_ph')} className={inputClass} style={inputStyle} />
              <DateField min={almatyToday()} value={nw.due} onChange={(e) => setNw({ ...nw, due: e.target.value })} className={inputClass} style={inputStyle} aria-label={t('vs.due')} />
              <button onClick={addWork} className="rounded-md px-4 py-2 text-sm font-medium text-white" style={{ background: RED }}>{t('vs.create')}</button>
              {nw.kind === 'vsk' && (
                <select value={nw.format} onChange={(e) => setNw({ ...nw, format: e.target.value as AsmFormat | '' })} aria-label={t('vs.format')} className={`${inputClass} sm:col-span-4`} style={inputStyle}>
                  <option value="">{t('vs.format_none')}</option>
                  {ASM_FORMATS.map((f) => <option key={f} value={f}>{t(`vs.f_${f}` as Key)}</option>)}
                </select>
              )}
              {nw.kind === 'sros' && (
                <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" checked={nw.team} onChange={(e) => setNw({ ...nw, team: e.target.checked })} className="h-4 w-4" /> <Users size={15} /> {t('vs.team_work')}</label>
              )}
              <input value={nw.description} onChange={(e) => setNw({ ...nw, description: e.target.value })} maxLength={2000} placeholder={t('vs.desc_ph')} className={`${inputClass} sm:col-span-4`} style={inputStyle} />
            </div>
          )}

          {/* ведомость */}
          <div className="overflow-x-auto rounded-2xl border" style={surface}>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  <th className="sticky left-0 z-[1] px-3 py-2 font-medium" style={{ background: 'var(--color-surface)' }}>{t('vs.c_student')}</th>
                  <th className="px-2 py-2 text-center font-medium">{t('vs.k_current')}<br /><span className="font-normal">{settings.w_current}%</span></th>
                  {works.map((a) => (
                    <th key={a.id} className="px-2 py-2 text-center font-medium" style={{ color: KIND_COLOR[a.kind] }}>
                      {t(`vs.k_${a.kind}` as Key)}{a.team_work ? ' 👥' : ''}<br /><span className="font-normal text-gray-500">{a.title.slice(0, 18)}</span>
                    </th>
                  ))}
                  <th className="px-3 py-2 text-center font-semibold">ВСК {tab}</th>
                </tr>
              </thead>
              <tbody>
                {report.map((r, i) => (
                  <tr key={r.student_id} className="vs-row border-t" style={{ borderColor: 'var(--color-border)', animationDelay: `${i * 0.03}s` }}>
                    <td className="sticky left-0 z-[1] whitespace-nowrap px-3 py-1.5 font-medium" style={{ background: 'var(--color-surface)' }}>{r.name}</td>
                    <td className="px-2 text-center tabular-nums text-gray-500">{fmt(part(r, 'current'))}</td>
                    {works.map((a) => {
                      const s = get(a.id, r.student_id)
                      return (
                        <td key={a.id} className="px-2 py-1 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {a.team_work && (
                              <select value={s?.team ?? ''} onChange={(e) => save(a, r.student_id, { team: e.target.value ? Number(e.target.value) : null })} className="rounded-md border px-0.5 py-1 text-xs" style={inputStyle} aria-label={t('vs.team')}>
                                <option value="">—</option>
                                {Array.from({ length: 8 }, (_, k) => <option key={k} value={k + 1}>{t('vs.team_n', { n: k + 1 })}</option>)}
                              </select>
                            )}
                            <input key={`${a.id}${r.student_id}${s?.value ?? ''}`} type="number" min={0} max={100} defaultValue={s?.value ?? ''} className={cell} style={{ ...inputStyle, borderColor: s?.value != null ? tone(s.value, pass) : 'var(--color-border)' }}
                              onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Math.min(100, Math.round(Number(e.target.value)))); if (v !== (s?.value ?? null)) save(a, r.student_id, { value: v }) }} />
                          </div>
                        </td>
                      )
                    })}
                    <td className="px-3 text-center"><span className="vs-total inline-block min-w-12 rounded-lg px-2 py-1 font-bold tabular-nums text-white" style={{ background: tone(total(r), pass) }}>{fmt(total(r))}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* оценить команду целиком */}
          {works.filter((a) => a.team_work).map((a) => {
            const teams = [...new Set(sc.filter((x) => x.assessment_id === a.id && x.team).map((x) => x.team as number))].sort((x, y) => x - y)
            if (!teams.length) return null
            return (
              <div key={a.id} className="vs-in rounded-2xl border p-3" style={surface}>
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold" style={{ color: KIND_COLOR.sros }}><Users size={15} /> {a.title}: {t('vs.team_grade')}</p>
                <div className="flex flex-wrap gap-2">
                  {teams.map((tm) => (
                    <form key={tm} className="flex items-center gap-1.5 rounded-xl border px-2 py-1 text-sm" style={{ borderColor: 'var(--color-border)' }}
                      onSubmit={(e) => { e.preventDefault(); const raw = String(new FormData(e.currentTarget).get('v') ?? '').trim(); const v = Number(raw); if (raw !== '' && v >= 0 && v <= 100) teamGrade(a, tm, Math.round(v)) }}>
                      <span>{t('vs.team_n', { n: tm })} <span className="text-xs text-gray-500">({sc.filter((x) => x.assessment_id === a.id && x.team === tm).length})</span></span>
                      <input name="v" type="number" required min={0} max={100} className={cell} style={inputStyle} />
                      <button className="rounded-md px-2 py-1 text-xs font-semibold text-white" style={{ background: KIND_COLOR.sros }}>OK</button>
                    </form>
                  ))}
                </div>
              </div>
            )
          })}
        </>
      ) : (
        /* итог семестра */
        <>
          <p className="text-sm text-gray-500">{current.has_exam ? t('vs.final_exam', { a: settings.w_admission, b: settings.w_exam }) : t('vs.final_noexam')} · {t('vs.pass', { n: pass })}</p>
          <div className="overflow-x-auto rounded-2xl border" style={surface}>
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-xs text-gray-500">
                <th className="px-3 py-2 font-medium">{t('vs.c_student')}</th><th className="px-2 text-center font-medium">ВСК 1</th><th className="px-2 text-center font-medium">ВСК 2</th>
                <th className="px-2 text-center font-medium">{t('vs.admission')}</th>{current.has_exam && <th className="px-2 text-center font-medium">{t('vs.exam')}</th>}<th className="px-3 text-center font-semibold">{t('vs.final')}</th>
              </tr></thead>
              <tbody>
                {report.map((r, i) => (
                  <tr key={r.student_id} className="vs-row border-t" style={{ borderColor: 'var(--color-border)', animationDelay: `${i * 0.03}s` }}>
                    <td className="whitespace-nowrap px-3 py-1.5 font-medium">{r.name}</td>
                    <td className="px-2 text-center tabular-nums" style={{ color: tone(r.v1, pass) }}>{fmt(r.v1)}</td>
                    <td className="px-2 text-center tabular-nums" style={{ color: tone(r.v2, pass) }}>{fmt(r.v2)}</td>
                    <td className="px-2 text-center font-semibold tabular-nums" style={{ color: tone(r.admission, pass) }}>{fmt(r.admission)}{r.admission !== null && r.admission < pass && <span className="ml-1 text-[10px] text-red-600">{t('vs.no_admit')}</span>}</td>
                    {current.has_exam && (
                      <td className="px-2 py-1 text-center">
                        {/* не допущен (допуск ниже порога) — экзамен ставить нельзя; база проверяет то же, учебной части можно */}
                        <input key={`ex${r.student_id}${r.exam ?? ''}`} type="number" min={0} max={100} defaultValue={r.exam ?? ''} className={cell} style={inputStyle}
                          disabled={!canSettings && r.admission !== null && r.admission < pass && r.exam === null}
                          title={r.admission !== null && r.admission < pass ? t('vs.no_exam_hint', { n: pass }) : undefined}
                          onBlur={(e) => { if (e.target.value !== String(r.exam ?? '')) saveExam(r.student_id, e.target.value) }} />
                      </td>
                    )}
                    <td className="px-3 text-center"><span className="vs-total inline-block min-w-12 rounded-lg px-2 py-1 font-bold tabular-nums text-white" style={{ background: tone(r.final, pass) }}>{fmt(r.final)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={commitFinals} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white" style={{ background: saved ? '#16a34a' : RED }}>
              <CheckCircle2 size={16} /> {saved ? t('vs.committed') : t('vs.commit')}
            </button>
            <button onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm" style={surface}><Download size={15} /> CSV</button>
          </div>
          <p className="text-xs text-gray-400">{t('vs.commit_hint')}</p>
        </>
      )}
    </div>
  )
}
