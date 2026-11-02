'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Save, CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { KIND_COLOR, type GradingSettings } from '@/lib/vsk'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
// стандартные границы, если не заданы (как в базе — vsk_bounds)
const defBounds = (y: number, sem: number, v: number) =>
  sem === 1 ? (v === 1 ? [`${y}-09-01`, `${y}-10-31`] : [`${y}-11-01`, `${y}-12-31`]) : v === 1 ? [`${y + 1}-01-08`, `${y + 1}-03-15`] : [`${y + 1}-03-16`, `${y + 1}-06-30`]

export default function GradingSettingsView({ initial, year, periods, subjects }: {
  initial: GradingSettings; year: number; periods: { semester: number; vsk: number; start_date: string; end_date: string }[]; subjects: { id: string; name: string; has_exam: boolean }[]
}) {
  const { t } = useI18n()
  const [w, setW] = useState(initial)
  const [pr, setPr] = useState(() => [1, 2].flatMap((sem) => [1, 2].map((v) => {
    const p = periods.find((x) => x.semester === sem && x.vsk === v)
    const [a, b] = defBounds(year, sem, v)
    return { sem, v, start: p?.start_date ?? a, end: p?.end_date ?? b }
  })))
  const [subs, setSubs] = useState(subjects)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState(false)
  const sumV = w.w_current + w.w_srs + w.w_sros + w.w_vsk
  const sumF = w.w_admission + w.w_exam

  async function save() {
    setErr('')
    if (sumV !== 100 || sumF !== 100) return setErr(t('vs.s_sum'))
    // периоды по порядку и без пересечений (ВСК1 → ВСК2 → следующий семестр)
    for (let i = 0; i < pr.length; i++) {
      if (!pr[i].start || !pr[i].end || pr[i].end < pr[i].start || (i > 0 && pr[i].start <= pr[i - 1].end)) return setErr(t('dberr.vsk_overlap'))
    }
    const supabase = createClient()
    const r1 = await supabase.from('grading_settings').update(w).eq('id', 1)
    if (r1.error) return setErr(dbMsg(r1.error.message, t))
    const r2 = await supabase.from('vsk_periods').upsert(pr.map((p) => ({ academic_year: year, semester: p.sem, vsk: p.v, start_date: p.start, end_date: p.end })), { onConflict: 'academic_year,semester,vsk' })
    if (r2.error) return setErr(dbMsg(r2.error.message, t))
    setOk(true)
    setTimeout(() => setOk(false), 2000)
  }

  async function toggleExam(id: string, has: boolean) {
    setSubs((xs) => xs.map((x) => (x.id === id ? { ...x, has_exam: has } : x)))
    const supabase = createClient()
    const { error } = await supabase.from('subjects').update({ has_exam: has }).eq('id', id)
    if (error) setErr(dbMsg(error.message, t))
  }

  const slider = (k: keyof GradingSettings, label: string, color: string) => (
    <label className="block">
      <span className="flex items-center justify-between text-sm"><span className="font-medium" style={{ color }}>{label}</span><b className="tabular-nums">{w[k]}%</b></span>
      <input type="range" min={0} max={100} step={5} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} className="w-full" style={{ accentColor: color }} />
    </label>
  )

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-8">
      <Link href="/grades/vsk" className="inline-flex items-center gap-1 text-sm text-gray-500"><ArrowLeft size={15} /> {t('vs.title')}</Link>
      <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('vs.s_title')}</h1>
      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-sm">{err}</p>}

      <div className="grid gap-5 md:grid-cols-2">
        <section className="space-y-3 rounded-2xl border p-4" style={surface}>
          <h2 className="font-semibold">{t('vs.s_vsk')}</h2>
          {/* полоса, показывающая доли */}
          <div className="flex h-3 overflow-hidden rounded-full">
            {([['w_current', '#64748b'], ['w_srs', KIND_COLOR.srs], ['w_sros', KIND_COLOR.sros], ['w_vsk', KIND_COLOR.vsk]] as const).map(([k, c]) => (
              <span key={k} style={{ width: `${w[k]}%`, background: c, transition: 'width .3s ease' }} />
            ))}
          </div>
          {slider('w_current', t('vs.k_current'), '#64748b')}
          {slider('w_srs', t('vs.k_srs_full'), KIND_COLOR.srs)}
          {slider('w_sros', t('vs.k_sros_full'), KIND_COLOR.sros)}
          {slider('w_vsk', t('vs.k_vsk_full'), KIND_COLOR.vsk)}
          <p className={`text-sm font-semibold ${sumV === 100 ? 'text-green-700' : 'text-red-600'}`}>{t('vs.s_total', { n: sumV })}</p>
        </section>

        <section className="space-y-3 rounded-2xl border p-4" style={surface}>
          <h2 className="font-semibold">{t('vs.s_final')}</h2>
          {slider('w_admission', t('vs.admission'), '#0f766e')}
          {slider('w_exam', t('vs.exam'), RED)}
          <p className={`text-sm font-semibold ${sumF === 100 ? 'text-green-700' : 'text-red-600'}`}>{t('vs.s_total', { n: sumF })}</p>
          <label className="flex items-center justify-between text-sm"><span>{t('vs.s_pass')}</span>
            <input type="number" min={0} max={100} value={w.pass_min} onChange={(e) => setW({ ...w, pass_min: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="w-20 rounded-md border px-2 py-1 text-right" style={{ borderColor: 'var(--color-border)' }} />
          </label>
          <p className="text-xs text-gray-500">{t('vs.s_final_hint')}</p>
        </section>
      </div>

      <section className="space-y-3 rounded-2xl border p-4" style={surface}>
        <h2 className="font-semibold">{t('vs.s_periods', { y: `${year}–${year + 1}` })}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {pr.map((p, i) => (
            <div key={`${p.sem}${p.v}`} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
              <b className="w-full">{t('vs.sem', { n: p.sem })} · ВСК {p.v}</b>
              <input type="date" value={p.start} onChange={(e) => setPr(pr.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} className="rounded-md border px-2 py-1" style={{ borderColor: 'var(--color-border)' }} />
              —
              <input type="date" value={p.end} onChange={(e) => setPr(pr.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} className="rounded-md border px-2 py-1" style={{ borderColor: 'var(--color-border)' }} />
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500">{t('vs.s_periods_hint')}</p>
      </section>

      <button onClick={save} className="inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold text-white" style={{ background: ok ? '#16a34a' : RED }}>
        {ok ? <CheckCircle2 size={16} /> : <Save size={16} />} {ok ? t('vs.s_saved') : t('vs.s_save')}
      </button>

      <section className="space-y-2 rounded-2xl border p-4" style={surface}>
        <h2 className="font-semibold">{t('vs.s_exams')}</h2>
        <p className="text-xs text-gray-500">{t('vs.s_exams_hint')}</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {subs.map((s) => (
            <label key={s.id} className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
              <span className="truncate">{s.name}</span>
              <span className="flex items-center gap-2 text-xs text-gray-500">{s.has_exam ? t('vs.s_with_exam') : t('vs.s_no_exam')}
                <input type="checkbox" checked={s.has_exam} onChange={(e) => toggleExam(s.id, e.target.checked)} className="h-4 w-4" style={{ accentColor: RED }} />
              </span>
            </label>
          ))}
        </div>
      </section>
      <p className="text-xs text-gray-400">{t(('vs.s_note') as Key)}</p>
    </div>
  )
}
