'use client'

import { useMemo, useState } from 'react'
import { dbMsg } from '@/lib/dbError'
import Link from 'next/link'
import {
  GraduationCap, Users, UserCheck, AlertTriangle, ClipboardX, TrendingUp, TrendingDown, Minus, BookOpen,
  PartyPopper, Sparkles, MessageSquare, Bot, ChevronRight, Printer, BarChart3,
} from 'lucide-react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import type { Key } from '@/lib/i18n/dict'
import { GoalsPanel, BenchmarkPanel, RankingsPanel, AiReportButton } from './DirectorExtras'

type N = number | null
export type Overview = {
  days: number
  totals: { students: number; teachers: number; groups: number; parents: number }
  kpi: { avg: N; avg_prev: N; att: N; att_prev: N; grades: number; debts: number; hw_rate: N; at_risk: number }
  groups: { id: string; name: string; students: number; avg: N; avg_prev: N; att: N; att_prev: N; debts: number; at_risk: number }[]
  risk: { id: string; name: string | null; group: string | null; avg: N; att: N; absences: number; debts: number; score: number }[]
  subjects: { name: string; avg: number; n: number; avg_prev?: number | null }[]
  targets?: Partial<Record<'avg' | 'att' | 'hw_rate', number>>
  benchmarks: { id: string; label: string; metric: 'avg' | 'att' | 'hw_rate'; value: number; source: string | null }[]
  weeks: { week: string; avg: N; att: N }[]
  teachers: { id: string; name: string | null; groups: number; grades: number; att_marks: number; homework: number; to_check: number; last: string | null }[]
  activity: { events: number; praises: number; ai_lessons: number; messages: number }
}

const RED = 'var(--color-primary)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

// цвет оценки по шкале колледжа
const tone = (v: N, good = 75, bad = 50) =>
  v === null ? 'var(--color-border)' : v >= good ? '#16a34a' : v >= bad ? '#d97706' : '#dc2626'

function Delta({ now, prev, unit = '' }: { now: N; prev: N; unit?: string }) {
  if (now === null || prev === null) return <span className="text-xs text-gray-400">—</span>
  const d = Math.round((now - prev) * 10) / 10
  const Icon = d > 0 ? TrendingUp : d < 0 ? TrendingDown : Minus
  const c = d > 0 ? '#16a34a' : d < 0 ? '#dc2626' : 'var(--color-ink)'
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold" style={{ color: c }}>
      <Icon size={13} /> {d > 0 ? '+' : ''}{d}{unit}
    </span>
  )
}

function Bar({ value, max = 100, color }: { value: N; max?: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, ((value ?? 0) / max) * 100))}%`, background: color, transition: 'width .8s ease' }} />
    </div>
  )
}

export default function DirectorDashboard({ data: raw, error, days, name, role = 'director' }: { data: Overview | null; error: string | null; days: number; name: string; role?: string }) {
  const { t } = useI18n()
  // воспитательной части база не отдаёт предметы и преподавателей — эти блоки скрываем
  const noSubj = !!raw && !Array.isArray(raw.subjects)
  const data = useMemo<Overview | null>(
    () => raw && { ...raw, subjects: raw.subjects ?? [], teachers: raw.teachers ?? [], risk: raw.risk ?? [], groups: raw.groups ?? [], weeks: raw.weeks ?? [], benchmarks: raw.benchmarks ?? [] },
    [raw],
  )
  const [sort, setSort] = useState<'name' | 'avg' | 'att' | 'risk'>('name')

  const groups = useMemo(() => {
    const g = [...(data?.groups ?? [])]
    if (sort === 'avg') g.sort((a, b) => (a.avg ?? 999) - (b.avg ?? 999))
    if (sort === 'att') g.sort((a, b) => (a.att ?? 999) - (b.att ?? 999))
    if (sort === 'risk') g.sort((a, b) => b.at_risk - a.at_risk || b.debts - a.debts)
    return g
  }, [data, sort])

  if (error || !data) {
    return (
      <div className="p-6">
        <p className="ai-bad ai-tone rounded-xl border px-4 py-3 text-sm">{t('dir.error')} {error ? `(${dbMsg(error, t)})` : ''}</p>
      </div>
    )
  }

  const k = data.kpi
  const weeks = data.weeks.map((w) => ({ ...w, label: fmtDM(w.week + 'T12:00:00+05:00') }))
  const PERIODS: { d: number; label: Key }[] = [
    { d: 7, label: 'dir.p7' },
    { d: 30, label: 'dir.p30' },
    { d: 90, label: 'dir.p90' },
  ]

  const cards = [
    { icon: GraduationCap, label: t('dir.k_avg'), value: k.avg ?? '—', sub: <Delta now={k.avg} prev={k.avg_prev} />, color: tone(k.avg) },
    { icon: UserCheck, label: t('dir.k_att'), value: k.att === null ? '—' : `${k.att}%`, sub: <Delta now={k.att} prev={k.att_prev} unit="%" />, color: tone(k.att, 90, 75) },
    { icon: BookOpen, label: t('dir.k_hw'), value: k.hw_rate === null ? '—' : `${k.hw_rate}%`, sub: <span className="text-xs text-gray-500">{t('dir.k_debts', { n: k.debts })}</span>, color: tone(k.hw_rate, 85, 60) },
    { icon: AlertTriangle, label: t('dir.k_risk'), value: k.at_risk, sub: <span className="text-xs text-gray-500">{t('dir.k_of', { n: data.totals.students })}</span>, color: k.at_risk ? '#dc2626' : '#16a34a' },
  ]

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      {/* шапка */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}>
            <BarChart3 size={14} /> {t('dir.kicker')}
          </p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('dir.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {name ? t('dir.hello', { name: name.split(/\s+/)[1] || name.split(/\s+/)[0] }) + ' ' : ''}
            {t('dir.sub', { students: data.totals.students, teachers: data.totals.teachers, groups: data.totals.groups })}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <AiReportButton days={days} />
          <div className="flex rounded-xl border p-1" style={surface}>
            {PERIODS.map((p) => (
              <Link
                key={p.d}
                href={`/director?days=${p.d}`}
                className="rounded-lg px-3 py-1.5 text-xs font-medium"
                style={days === p.d ? { background: RED, color: '#fff' } : undefined}
              >
                {t(p.label)}
              </Link>
            ))}
          </div>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium" style={surface}>
            <Printer size={14} /> {t('dir.print')}
          </button>
        </div>
      </div>

      {/* главные показатели */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c, i) => (
          <div key={i} className="ai-in rounded-2xl border p-4" style={{ ...surface, animationDelay: `${i * 0.06}s` }}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500">{c.label}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${c.color} 14%, transparent)`, color: c.color }}>
                <c.icon size={16} />
              </span>
            </div>
            <p className="text-2xl font-bold sm:text-3xl" style={{ color: c.color }}>{c.value}</p>
            <div className="mt-1">{c.sub}</div>
          </div>
        ))}
      </div>

      <GoalsPanel data={{ ...data, benchmarks: data.benchmarks ?? [] }} canEdit={role === 'director' || role === 'admin'} />
      <BenchmarkPanel data={{ ...data, benchmarks: data.benchmarks ?? [] }} />

      <div className="grid gap-5 lg:grid-cols-5">
        {/* динамика */}
        <section className={`ai-in rounded-2xl border p-4 ${noSubj ? 'lg:col-span-5' : 'lg:col-span-3'}`} style={surface}>
          <h2 className="mb-3 font-semibold">{t('dir.trend')}</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeks} margin={{ left: -18, right: 8, top: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--color-gray-500, #888)' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--color-gray-500, #888)' }} />
                <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="avg" name={t('dir.k_avg')} stroke="#C41230" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                <Line type="monotone" dataKey="att" name={t('dir.k_att')} stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* предметы */}
        {!noSubj && (
        <section className="ai-in ai-in-1 rounded-2xl border p-4 lg:col-span-2" style={surface}>
          <h2 className="mb-3 font-semibold">{t('dir.subjects')}</h2>
          <div className="space-y-2.5">
            {data.subjects.slice(0, 7).map((s) => (
              <div key={s.name}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 font-semibold" style={{ color: tone(s.avg) }}>{s.avg}</span>
                </div>
                <Bar value={s.avg} color={tone(s.avg)} />
              </div>
            ))}
            {data.subjects.length === 0 && <p className="text-sm text-gray-500">{t('dir.no_data')}</p>}
          </div>
        </section>
        )}
      </div>

      <RankingsPanel data={data} />

      {/* группы */}
      <section className="ai-in rounded-2xl border" style={surface}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
          <h2 className="font-semibold">{t('dir.groups')}</h2>
          <div className="no-print flex gap-1 text-xs">
            {(['name', 'avg', 'att', 'risk'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSort(s)}
                className="rounded-full border px-2.5 py-1"
                style={sort === s ? { background: RED, borderColor: RED, color: '#fff' } : { borderColor: 'var(--color-border)' }}
              >
                {t(`dir.sort_${s}` as Key)}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="px-4 py-2 font-medium">{t('dir.c_group')}</th>
                <th className="px-2 py-2 font-medium">{t('dir.c_students')}</th>
                <th className="px-2 py-2 font-medium">{t('dir.k_avg')}</th>
                <th className="px-2 py-2 font-medium">{t('dir.k_att')}</th>
                <th className="px-2 py-2 font-medium">{t('dir.c_debts')}</th>
                <th className="px-4 py-2 font-medium">{t('dir.c_risk')}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id} className="border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <td className="px-4 py-2.5 font-semibold">{g.name}</td>
                  <td className="px-2 py-2.5">{g.students}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-9 font-semibold" style={{ color: tone(g.avg) }}>{g.avg ?? '—'}</span>
                      <div className="w-16"><Bar value={g.avg} color={tone(g.avg)} /></div>
                      <Delta now={g.avg} prev={g.avg_prev} />
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-10 font-semibold" style={{ color: tone(g.att, 90, 75) }}>{g.att === null ? '—' : `${g.att}%`}</span>
                      <div className="w-16"><Bar value={g.att} color={tone(g.att, 90, 75)} /></div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5">{g.debts || <span className="text-gray-400">0</span>}</td>
                  <td className="px-4 py-2.5">
                    {g.at_risk ? <span className="ai-bad ai-tone rounded-full border px-2 py-0.5 text-xs font-semibold">{g.at_risk}</span> : <span className="text-gray-400">0</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className={`grid gap-5 ${noSubj ? '' : 'lg:grid-cols-2'}`}>
        {/* зона риска */}
        <section className="ai-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={17} style={{ color: '#dc2626' }} /> {t('dir.risk')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('dir.risk_hint')}</p>
          <div className="space-y-1.5">
            {data.risk.map((r) => (
              <Link key={r.id} href={`/u/${r.id}`} className="chat-row flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{r.name || '—'} <span className="font-normal text-gray-500">· {r.group || '—'}</span></p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    {r.avg !== null && r.avg < 65 && <span className="ai-bad ai-tone rounded-full border px-1.5">{t('dir.r_avg', { v: r.avg })}</span>}
                    {r.att !== null && r.att < 85 && <span className="ai-warn ai-tone rounded-full border px-1.5">{t('dir.r_att', { v: r.att, n: r.absences })}</span>}
                    {r.debts > 0 && <span className="ai-warn ai-tone rounded-full border px-1.5">{t('dir.r_debts', { n: r.debts })}</span>}
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-gray-400" />
              </Link>
            ))}
            {data.risk.length === 0 && <p className="ai-ok ai-tone rounded-xl border px-3 py-2 text-sm">{t('dir.risk_none')}</p>}
          </div>
        </section>

        {/* преподаватели */}
        {!noSubj && (
        <section className="ai-in ai-in-1 rounded-2xl border p-4" style={surface}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><Users size={17} style={{ color: RED }} /> {t('dir.teachers')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('dir.teachers_hint', { d: data.days })}</p>
          <div className="space-y-1.5">
            {data.teachers.map((tc) => {
              const idle = !tc.last || Date.parse(tc.last) < Date.parse(weeks[weeks.length - 1]?.week ?? '1970-01-01') - 7 * 864e5
              return (
                <Link key={tc.id} href={`/u/${tc.id}`} className="chat-row flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{tc.name || '—'}</p>
                    <p className="text-[11px] text-gray-500">
                      {t('dir.t_line', { g: tc.grades, a: tc.att_marks, h: tc.homework })}
                      {tc.to_check > 0 && <span style={{ color: '#d97706' }}> · {t('dir.t_check', { n: tc.to_check })}</span>}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${idle ? 'ai-warn ai-tone' : 'ai-ok ai-tone'}`}>
                    {tc.last ? fmtDM(tc.last) : t('dir.t_never')}
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
        )}
      </div>

      {/* жизнь колледжа */}
      <section className="ai-in grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { icon: PartyPopper, label: t('dir.a_events'), v: data.activity.events },
          { icon: Sparkles, label: t('dir.a_praises'), v: data.activity.praises },
          { icon: Bot, label: t('dir.a_ai'), v: data.activity.ai_lessons },
          { icon: MessageSquare, label: t('dir.a_msgs'), v: data.activity.messages },
        ].map((a, i) => (
          <div key={i} className="flex items-center gap-3 rounded-2xl border p-3.5" style={surface}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-red)', color: RED }}>
              <a.icon size={17} />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-bold leading-tight">{a.v}</p>
              <p className="truncate text-[11px] text-gray-500">{a.label}</p>
            </div>
          </div>
        ))}
      </section>

      <p className="flex items-center gap-1.5 pb-4 text-[11px] text-gray-400">
        <ClipboardX size={12} /> {t('dir.privacy')}
      </p>
    </div>
  )
}
