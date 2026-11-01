'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ClipboardX, Award, Users, Clock, Download, CheckCircle2, ShieldCheck } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import type { Key } from '@/lib/i18n/dict'

export type Control = {
  period: { type: string; number: number; end: string } | null
  academic_year: number
  empty_journals: { teacher: string | null; teacher_id: string; subject: string; group: string; missing: number; last: string }[]
  finals: { teacher: string | null; subject: string; group: string; total: number; done: number }[]
  load: { teacher: string | null; teacher_id: string; lessons: number; groups: number; subjects: number; hours: number }[]
  windows: { group: string; day: number; from: string; to: string; minutes: number }[]
}
type Tab = 'empty' | 'finals' | 'load' | 'windows'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const DAY: Key[] = ['sc.today', 'ctl.d1', 'ctl.d2', 'ctl.d3', 'ctl.d4', 'ctl.d5', 'ctl.d6']

// выгрузка в CSV (Excel открывает его сразу; BOM — чтобы кириллица читалась правильно)
function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function ControlView({ data, error }: { data: Control | null; error: string | null }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<Tab>('empty')
  if (error || !data) return <div className="p-6"><p className="ai-bad ai-tone rounded-xl border px-4 py-3 text-sm">{t('dir.error')} {error ? `(${error})` : ''}</p></div>

  const finalsDone = data.finals.reduce((s, f) => s + f.done, 0)
  const finalsTotal = data.finals.reduce((s, f) => s + f.total, 0)
  const avgLoad = data.load.length ? data.load.reduce((s, l) => s + l.hours, 0) / data.load.filter((l) => l.lessons > 0).length || 0 : 0
  const periodLabel = data.period ? t('ctl.period', { n: data.period.number, type: t(`ctl.pt_${data.period.type}` as Key), date: fmtDM(data.period.end + 'T12:00:00+05:00') }) : t('ctl.year', { y: `${data.academic_year}–${data.academic_year + 1}` })

  const cards: { k: Tab; icon: typeof Clock; label: string; value: string; bad: boolean }[] = [
    { k: 'empty', icon: ClipboardX, label: t('ctl.empty'), value: String(data.empty_journals.reduce((s, e) => s + e.missing, 0)), bad: data.empty_journals.length > 0 },
    { k: 'finals', icon: Award, label: t('ctl.finals'), value: finalsTotal ? `${Math.round((finalsDone / finalsTotal) * 100)}%` : '—', bad: finalsTotal > 0 && finalsDone < finalsTotal },
    { k: 'load', icon: Users, label: t('ctl.load'), value: `${Math.round(avgLoad * 10) / 10} ${t('ctl.h_week')}`, bad: false },
    { k: 'windows', icon: Clock, label: t('ctl.windows'), value: String(data.windows.length), bad: data.windows.length > 0 },
  ]

  function exportTab() {
    if (tab === 'empty') downloadCsv('pustye-zhurnaly.csv', [[t('ctl.c_teacher'), t('ctl.c_subject'), t('dir.c_group'), t('ctl.c_missing'), t('ctl.c_last')], ...data!.empty_journals.map((e) => [e.teacher ?? '', e.subject, e.group, e.missing, e.last])])
    if (tab === 'finals') downloadCsv('itogovye.csv', [[t('ctl.c_teacher'), t('ctl.c_subject'), t('dir.c_group'), t('ctl.c_done'), t('dir.c_students')], ...data!.finals.map((f) => [f.teacher ?? '', f.subject, f.group, f.done, f.total])])
    if (tab === 'load') downloadCsv('nagruzka.csv', [[t('ctl.c_teacher'), t('ctl.c_lessons'), t('ctl.c_hours'), t('ctl.c_groups'), t('ctl.c_subjects')], ...data!.load.map((l) => [l.teacher ?? '', l.lessons, l.hours, l.groups, l.subjects])])
    if (tab === 'windows') downloadCsv('okna.csv', [[t('dir.c_group'), t('ctl.c_day'), t('ctl.c_from'), t('ctl.c_to'), t('ctl.c_min')], ...data!.windows.map((w) => [w.group, t(DAY[w.day]), w.from, w.to, Math.round(w.minutes)])])
  }

  const empty = (text: string) => (
    <p className="ai-ok ai-tone flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm"><CheckCircle2 size={16} /> {text}</p>
  )

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-8">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><ShieldCheck size={14} /> {t('ctl.kicker')}</p>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('ctl.title')}</h1>
        <p className="mt-1 text-sm text-gray-500">{t('ctl.sub')}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c, i) => (
          <button key={c.k} onClick={() => setTab(c.k)} className="ai-in rounded-2xl border p-4 text-left transition-transform hover:-translate-y-0.5"
            style={{ ...surface, borderColor: tab === c.k ? RED : 'var(--color-border)', animationDelay: `${i * 0.06}s` }}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs text-gray-500">{c.label}</span>
              <c.icon size={16} style={{ color: c.bad ? '#dc2626' : '#16a34a' }} />
            </div>
            <p className="text-2xl font-bold" style={{ color: c.bad ? '#dc2626' : undefined }}>{c.value}</p>
          </button>
        ))}
      </div>

      <section className="ai-in rounded-2xl border p-4" style={surface}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">{cards.find((c) => c.k === tab)!.label}</h2>
            <p className="text-xs text-gray-500">{t(`ctl.h_${tab}` as Key, { p: periodLabel })}</p>
          </div>
          <button onClick={exportTab} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
            <Download size={13} /> {t('ctl.export')}
          </button>
        </div>

        <div key={tab} className="overflow-x-auto">
          {tab === 'empty' && (data.empty_journals.length === 0 ? empty(t('ctl.empty_ok')) : (
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-xs text-gray-500"><th className="py-2">{t('ctl.c_teacher')}</th><th>{t('ctl.c_subject')}</th><th>{t('dir.c_group')}</th><th>{t('ctl.c_missing')}</th><th>{t('ctl.c_last')}</th></tr></thead>
              <tbody>
                {data.empty_journals.map((e, i) => (
                  <tr key={i} className="ai-in border-t" style={{ borderColor: 'var(--color-border)', animationDelay: `${i * 0.03}s` }}>
                    <td className="py-2"><Link href={`/u/${e.teacher_id}`} className="font-medium hover:underline">{e.teacher || '—'}</Link></td>
                    <td>{e.subject}</td><td>{e.group}</td>
                    <td><span className="ai-bad ai-tone rounded-full border px-2 py-0.5 text-xs font-semibold">{e.missing}</span></td>
                    <td className="text-gray-500">{fmtDM(e.last + 'T12:00:00+05:00')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

          {tab === 'finals' && (data.finals.length === 0 ? empty(t('dir.no_data')) : (
            <div className="space-y-2">
              {data.finals.map((f, i) => {
                const p = f.total ? f.done / f.total : 0
                return (
                  <div key={i} className="ai-in" style={{ animationDelay: `${i * 0.03}s` }}>
                    <div className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="truncate"><b>{f.group}</b> · {f.subject} <span className="text-gray-500">· {f.teacher}</span></span>
                      <span className="shrink-0 font-semibold" style={{ color: p >= 1 ? '#16a34a' : p > 0 ? '#d97706' : '#dc2626' }}>{f.done}/{f.total}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                      <div className="h-full rounded-full" style={{ width: `${p * 100}%`, background: p >= 1 ? '#16a34a' : p > 0 ? '#d97706' : '#dc2626', transition: 'width .8s ease' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ))}

          {tab === 'load' && (
            <div className="space-y-2">
              {data.load.map((l, i) => {
                const max = Math.max(...data.load.map((x) => x.hours), 1)
                return (
                  <div key={l.teacher_id} className="ai-in flex items-center gap-3" style={{ animationDelay: `${i * 0.03}s` }}>
                    <Link href={`/u/${l.teacher_id}`} className="w-40 truncate text-sm font-medium hover:underline">{l.teacher || '—'}</Link>
                    <div className="h-3 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                      <div className="h-full rounded-full" style={{ width: `${(l.hours / max) * 100}%`, background: l.lessons === 0 ? '#9ca3af' : RED, transition: 'width .8s ease' }} />
                    </div>
                    <span className="w-44 shrink-0 text-right text-xs text-gray-500">{t('ctl.load_line', { h: l.hours, l: l.lessons, g: l.groups })}</span>
                  </div>
                )
              })}
            </div>
          )}

          {tab === 'windows' && (data.windows.length === 0 ? empty(t('ctl.windows_ok')) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {data.windows.map((w, i) => (
                <div key={i} className="ai-in ai-warn ai-tone flex items-center gap-3 rounded-xl border px-3 py-2 text-sm" style={{ animationDelay: `${i * 0.03}s` }}>
                  <Clock size={15} />
                  <span className="flex-1"><b>{w.group}</b> · {t(DAY[w.day])} · {w.from}–{w.to}</span>
                  <span className="font-semibold">{t('ctl.min', { n: Math.round(w.minutes) })}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
