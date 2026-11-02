'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Target, Trophy, Medal, TrendingUp, TrendingDown, Sparkles, Loader2, X as XIcon, Printer, Plus, Trash2, Settings2, Scale } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { aiFail } from '@/lib/aiErrors'
import type { Key } from '@/lib/i18n/dict'
import Rich from '@/app/ai/Rich'
import type { Overview } from './DirectorDashboard'

type Metric = 'avg' | 'att' | 'hw_rate'
const METRICS: Metric[] = ['att', 'avg', 'hw_rate']
const LABEL: Record<Metric, Key> = { avg: 'dir.k_avg', att: 'dir.k_att', hw_rate: 'dir.k_hw' }
const UNIT: Record<Metric, string> = { avg: '', att: '%', hw_rate: '%' }
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'

const fmt = (v: number | null | undefined, m: Metric) => (v === null || v === undefined ? '—' : `${Math.round(Number(v) * 10) / 10}${UNIT[m]}`)

/* ================= цели и ориентиры ================= */
export function GoalsPanel({ data, canEdit }: { data: Overview; canEdit: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [edit, setEdit] = useState(false)
  const [targets, setTargets] = useState<Record<Metric, string>>(() => ({
    avg: String(data.targets?.avg ?? 75), att: String(data.targets?.att ?? 90), hw_rate: String(data.targets?.hw_rate ?? 85),
  }))
  const [bm, setBm] = useState({ label: '', metric: 'att' as Metric, value: '', source: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ours: Record<Metric, number | null> = { avg: data.kpi.avg, att: data.kpi.att, hw_rate: data.kpi.hw_rate }

  async function save() {
    setBusy(true)
    setErr(null)
    const supabase = createClient()
    const rows = METRICS.map((m) => ({ metric: m, target: Math.max(0, Math.min(100, Number(targets[m]) || 0)), updated_at: new Date().toISOString() }))
    const { error } = await supabase.from('college_targets').upsert(rows)
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setEdit(false)
    router.refresh()
  }
  async function addBm() {
    if (!bm.label.trim() || bm.value === '') return
    setBusy(true)
    setErr(null)
    const { error } = await createClient().from('college_benchmarks').insert({
      label: bm.label.trim().slice(0, 100), metric: bm.metric, value: Math.max(0, Math.min(100, Number(bm.value))), source: bm.source.trim().slice(0, 200) || null,
    })
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setBm({ label: '', metric: bm.metric, value: '', source: '' })
    router.refresh()
  }
  async function delBm(id: string) {
    await createClient().from('college_benchmarks').delete().eq('id', id)
    router.refresh()
  }

  return (
    <section className="ai-in rounded-2xl border p-4" style={surface}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Target size={17} style={{ color: RED }} /> {t('dir.goals')}</h2>
        {canEdit && (
          <button onClick={() => setEdit((v) => !v)} className="no-print inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}>
            <Settings2 size={13} /> {edit ? t('dir.close') : t('dir.setup')}
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {METRICS.map((m, i) => {
          const v = ours[m]
          const tg = Number(data.targets?.[m] ?? 0)
          const pct = v === null || !tg ? 0 : Math.min(100, (Number(v) / tg) * 100)
          const ok = v !== null && Number(v) >= tg
          const gap = v === null ? null : Math.round((tg - Number(v)) * 10) / 10
          return (
            <div key={m} className="ai-in rounded-xl border p-3" style={{ borderColor: 'var(--color-border)', animationDelay: `${i * 0.06}s` }}>
              <p className="text-xs text-gray-500">{t(LABEL[m])}</p>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold">{fmt(v, m)}</span>
                <span className="text-xs text-gray-500">{t('dir.goal_of', { v: fmt(tg, m) })}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ok ? '#16a34a' : pct > 85 ? '#d97706' : '#dc2626', transition: 'width .9s ease' }} />
              </div>
              <p className="mt-1.5 text-[11px] font-medium" style={{ color: ok ? '#16a34a' : '#d97706' }}>
                {v === null ? t('dir.no_data') : ok ? t('dir.goal_ok') : t('dir.goal_gap', { v: `${gap}${UNIT[m]}` })}
              </p>
            </div>
          )
        })}
      </div>

      {edit && canEdit && (
        <div className="ai-in mt-4 space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
          <p className="text-xs font-semibold text-gray-500">{t('dir.set_targets')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {METRICS.map((m) => (
              <label key={m} className="text-xs text-gray-500">
                {t(LABEL[m])}
                <input type="number" min={0} max={100} value={targets[m]} onChange={(e) => setTargets({ ...targets, [m]: e.target.value })}
                  className="mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }} />
              </label>
            ))}
          </div>
          <button onClick={save} disabled={busy} className="rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60" style={{ background: RED }}>
            {busy ? '…' : t('dir.save')}
          </button>

          <p className="pt-2 text-xs font-semibold text-gray-500">{t('dir.add_bm')}</p>
          <p className="text-[11px] text-gray-400">{t('dir.add_bm_hint')}</p>
          <div className="grid gap-2 sm:grid-cols-4">
            <input value={bm.label} onChange={(e) => setBm({ ...bm, label: e.target.value })} placeholder={t('dir.bm_label')}
              className="rounded-lg border px-2.5 py-1.5 text-sm sm:col-span-2" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }} />
            <select value={bm.metric} onChange={(e) => setBm({ ...bm, metric: e.target.value as Metric })}
              className="rounded-lg border px-2.5 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
              {METRICS.map((m) => <option key={m} value={m}>{t(LABEL[m])}</option>)}
            </select>
            <input type="number" min={0} max={100} value={bm.value} onChange={(e) => setBm({ ...bm, value: e.target.value })} placeholder={t('dir.bm_value')}
              className="rounded-lg border px-2.5 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }} />
            <input value={bm.source} onChange={(e) => setBm({ ...bm, source: e.target.value })} placeholder={t('dir.bm_source')}
              className="rounded-lg border px-2.5 py-1.5 text-sm sm:col-span-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }} />
            <button onClick={addBm} disabled={busy} className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60" style={{ background: RED }}>
              <Plus size={13} /> {t('dir.add')}
            </button>
          </div>
          {data.benchmarks.length > 0 && (
            <div className="space-y-1">
              {data.benchmarks.map((b) => (
                <div key={b.id} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate">{b.label} · {t(LABEL[b.metric])}: <b>{fmt(b.value, b.metric)}</b>{b.source ? ` · ${b.source}` : ''}</span>
                  <button onClick={() => delBm(b.id)} className="text-red-600"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
          {err && <p className="ai-bad ai-tone rounded-lg border px-2.5 py-1.5 text-xs">{err}</p>}
        </div>
      )}
    </section>
  )
}

/* ================= сравнение с ориентирами ================= */
export function BenchmarkPanel({ data }: { data: Overview }) {
  const { t } = useI18n()
  const ours: Record<Metric, number | null> = { avg: data.kpi.avg, att: data.kpi.att, hw_rate: data.kpi.hw_rate }
  const byMetric = METRICS.map((m) => {
    const rows = [
      { label: t('dir.we'), value: ours[m], us: true },
      ...data.benchmarks.filter((b) => b.metric === m).map((b) => ({ label: b.label, value: Number(b.value), us: false })),
    ].filter((r) => r.value !== null) as { label: string; value: number; us: boolean }[]
    rows.sort((a, b) => b.value - a.value)
    return { m, rows, place: rows.findIndex((r) => r.us) + 1 }
  }).filter((x) => x.rows.length > 1)

  if (!byMetric.length) return null
  return (
    <section className="ai-in rounded-2xl border p-4" style={surface}>
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Scale size={17} style={{ color: RED }} /> {t('dir.compare')}</h2>
      <p className="mb-3 text-xs text-gray-500">{t('dir.compare_hint')}</p>
      <div className="grid gap-4 lg:grid-cols-3">
        {byMetric.map(({ m, rows, place }) => (
          <div key={m}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-sm font-medium">{t(LABEL[m])}</span>
              <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: place === 1 ? '#16a34a' : RED }}>
                {t('dir.place', { n: place, total: rows.length })}
              </span>
            </div>
            <div className="space-y-1.5">
              {rows.map((r, i) => (
                <div key={i} className="ai-in" style={{ animationDelay: `${i * 0.06}s` }}>
                  <div className="mb-0.5 flex justify-between text-xs">
                    <span className={r.us ? 'font-bold' : 'text-gray-500'}>{i + 1}. {r.label}</span>
                    <span className={r.us ? 'font-bold' : ''}>{fmt(r.value, m)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, r.value)}%`, background: r.us ? RED : '#9ca3af', transition: 'width .9s ease' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ================= рейтинги внутри колледжа ================= */
type G = Overview['groups'][number]
// сводный балл группы: средний балл и посещаемость поровну, минус штраф за студентов в зоне риска
const score = (g: { avg: number | null; att: number | null; at_risk?: number; students?: number }) =>
  g.avg === null && g.att === null ? null : ((g.avg ?? g.att ?? 0) + (g.att ?? g.avg ?? 0)) / 2 - (g.students ? ((g.at_risk ?? 0) / g.students) * 20 : 0)

export function RankingsPanel({ data }: { data: Overview }) {
  const { t } = useI18n()
  const ranked = useMemo(() => {
    const now = data.groups.map((g) => ({ g, s: score(g) })).filter((x) => x.s !== null) as { g: G; s: number }[]
    now.sort((a, b) => b.s - a.s)
    const prev = data.groups.map((g) => ({ id: g.id, s: score({ avg: g.avg_prev, att: g.att_prev }) })).filter((x) => x.s !== null) as { id: string; s: number }[]
    prev.sort((a, b) => b.s - a.s)
    return now.map((x, i) => {
      const pi = prev.findIndex((p) => p.id === x.g.id)
      return { ...x, place: i + 1, move: pi < 0 ? null : pi - i }
    })
  }, [data.groups])
  const movers = data.subjects
    .filter((s) => s.avg_prev !== null && s.avg_prev !== undefined)
    .map((s) => ({ name: s.name, d: Math.round((s.avg - Number(s.avg_prev)) * 10) / 10 }))
    .sort((a, b) => b.d - a.d)
  const up = movers.filter((x) => x.d > 0).slice(0, 3)
  const down = movers.filter((x) => x.d < 0).slice(-3).reverse()
  const medal = ['🥇', '🥈', '🥉']

  if (!ranked.length && !movers.length) return null
  return (
    <section className="ai-in rounded-2xl border p-4" style={surface}>
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Trophy size={17} style={{ color: '#d97706' }} /> {t('dir.rank')}</h2>
      <p className="mb-3 text-xs text-gray-500">{t('dir.rank_hint')}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-1.5">
          {ranked.map(({ g, s, place, move }, i) => (
            <div key={g.id} className="ai-in flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: place <= 3 ? '#fde68a' : 'var(--color-border)', background: place <= 3 ? 'color-mix(in srgb, #fbbf24 8%, transparent)' : undefined, animationDelay: `${i * 0.05}s` }}>
              <span className="w-7 text-center text-lg">{medal[place - 1] ?? <span className="text-sm font-bold text-gray-400">{place}</span>}</span>
              <span className="flex-1 truncate font-semibold">{g.name}</span>
              <span className="text-xs text-gray-500">{Math.round(s)}</span>
              {move !== null && move !== 0 && (
                <span className="inline-flex items-center text-[11px] font-bold" style={{ color: move > 0 ? '#16a34a' : '#dc2626' }}>
                  {move > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {Math.abs(move)}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="space-y-4">
          {up.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold" style={{ color: '#16a34a' }}><Medal size={13} /> {t('dir.rank_up')}</p>
              {up.map((x) => <p key={x.name} className="flex justify-between py-0.5 text-sm"><span className="truncate">{x.name}</span><b style={{ color: '#16a34a' }}>+{x.d}</b></p>)}
            </div>
          )}
          {down.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold" style={{ color: '#dc2626' }}><TrendingDown size={13} /> {t('dir.rank_down')}</p>
              {down.map((x) => <p key={x.name} className="flex justify-between py-0.5 text-sm"><span className="truncate">{x.name}</span><b style={{ color: '#dc2626' }}>{x.d}</b></p>)}
            </div>
          )}
          {!up.length && !down.length && <p className="text-xs text-gray-500">{t('dir.rank_nodelta')}</p>}
        </div>
      </div>
    </section>
  )
}

/* ================= ИИ-отчёт ================= */
export function AiReportButton({ days }: { days: number }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch('/api/ai/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error === 'limit' ? dbMsg(j.message || '', t) : j.error === 'no_key' ? t('ai.no_key') : aiFail(j.reason, t))
      setText(j.text)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button onClick={run} disabled={busy} className="no-print inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white disabled:opacity-70" style={{ background: 'linear-gradient(135deg, var(--color-primary), #8E0C22)' }}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? t('dir.ai_busy') : t('dir.ai')}
      </button>
      {err && <span className="ai-bad ai-tone rounded-lg border px-2 py-1 text-xs">{err}</span>}
      {text && (
        <div className="app-modal fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setText(null)}>
          <div className="ai-in max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5" style={surface} onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold"><Sparkles size={16} style={{ color: RED }} /> {t('dir.ai_title', { d: days })}</p>
              <div className="flex gap-1">
                <button onClick={() => window.print()} className="rounded-lg p-1.5 hover:bg-black/5" aria-label={t('dir.print')}><Printer size={16} /></button>
                <button onClick={() => setText(null)} className="rounded-lg p-1.5 hover:bg-black/5"><XIcon size={16} /></button>
              </div>
            </div>
            <div className="text-sm leading-relaxed"><Rich text={text} /></div>
            <p className="mt-4 text-[11px] text-gray-400">{t('dir.ai_note')}</p>
          </div>
        </div>
      )}
    </>
  )
}
