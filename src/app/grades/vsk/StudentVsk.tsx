'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, CalendarClock, ClipboardCheck, Users } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { fmtDM } from '@/lib/i18n/units'
import { fmt, tone, KIND_COLOR, type Assessment, type ReportRow, type Score, type GradingSettings } from '@/lib/vsk'

export type SubjectVsk = { subject_id: string; subject: string; teacher: string | null; row: ReportRow | null; works: (Assessment & { score: Score | null })[] }
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'

// кольцо-индикатор, заполняется анимацией
function Ring({ value, label, pass, size = 64 }: { value: number | null; label: string; pass: number; size?: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  const p = value === null ? 0 : Math.max(0, Math.min(100, value)) / 100
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-label={`${label}: ${fmt(value)}`}>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-border)" strokeWidth="6" />
        <circle className="vs-ring" cx="32" cy="32" r={r} fill="none" stroke={tone(value, pass)} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} style={{ ['--off' as string]: `${c * (1 - p)}`, ['--full' as string]: `${c}` }} transform="rotate(-90 32 32)" />
        <text x="32" y="36" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">{fmt(value)}</text>
      </svg>
      <span className="text-[11px] font-medium text-gray-500">{label}</span>
    </div>
  )
}

export default function StudentVsk({ subjects, year, sem, settings, childName }: { subjects: SubjectVsk[]; year: number; sem: 1 | 2; settings: GradingSettings; childName: string | null }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const pass = settings?.pass_min ?? 50
  // ближайшие сроки СРС/СРОС, по которым ещё нет оценки
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }))
  const upcoming = subjects.flatMap((s) => s.works.filter((w) => w.due_date && w.due_date >= today && w.score?.value == null).map((w) => ({ ...w, subject: s.subject })))
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')).slice(0, 5)

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><ClipboardCheck size={14} /> {t('vs.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{childName ? t('vs.title_child', { name: childName }) : t('vs.my_title')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('vs.student_sub', { a: settings.w_current, b: settings.w_srs, c: settings.w_sros, d: settings.w_vsk })}</p>
        </div>
        <div className="flex rounded-full border p-1" style={surface}>
          {[1, 2].map((s) => <Link key={s} href={`/grades/vsk?sem=${s}&y=${year}`} className="rounded-full px-3 py-1 text-sm font-medium" style={s === sem ? { background: RED, color: '#fff' } : undefined}>{t('vs.sem', { n: s })}</Link>)}
        </div>
      </div>

      {upcoming.length > 0 && (
        <section className="vs-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-2 flex items-center gap-1.5 font-semibold"><CalendarClock size={17} style={{ color: RED }} /> {t('vs.upcoming')}</h2>
          <div className="space-y-1.5">
            {upcoming.map((w) => (
              <div key={w.id} className="flex items-center gap-2 text-sm">
                <span className="w-14 shrink-0 whitespace-nowrap text-xs font-semibold" style={{ color: RED }}>{fmtDM(w.due_date + 'T12:00:00+05:00')}</span>
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: KIND_COLOR[w.kind] }}>{t(`vs.k_${w.kind}` as Key)}</span>
                <span className="min-w-0 flex-1 truncate">{w.title}{w.team_work ? ' 👥' : ''}</span>
                <span className="shrink-0 text-xs text-gray-500">{w.subject}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {subjects.map((s, i) => {
          const r = s.row
          const isOpen = open === s.subject_id
          return (
            <section key={s.subject_id} className="vs-in rounded-2xl border p-4" style={{ ...surface, animationDelay: `${i * 0.05}s` }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{s.subject}</h2>
                  <p className="truncate text-xs text-gray-500">{s.teacher ?? '—'}</p>
                </div>
                {r?.final !== null && r?.final !== undefined && (
                  <span className="vs-total shrink-0 rounded-xl px-3 py-1 text-lg font-black text-white" style={{ background: tone(r.final, pass) }}>{fmt(r.final)}</span>
                )}
              </div>
              <div className="mt-3 flex justify-around">
                <Ring value={r?.v1 ?? null} label="ВСК 1" pass={pass} />
                <Ring value={r?.v2 ?? null} label="ВСК 2" pass={pass} />
                <Ring value={r?.admission ?? null} label={t('vs.admission')} pass={pass} />
                {r?.has_exam !== false && <Ring value={r?.exam ?? null} label={t('vs.exam')} pass={pass} />}
              </div>
              {r?.admission !== null && r?.admission !== undefined && r.admission < pass && (
                <p className="mt-2 rounded-lg px-2 py-1 text-center text-xs font-medium text-red-700" style={{ background: '#FEE2E2' }}>
                  {t('vs.risk_n', { have: Math.round(r.admission), n: pass, need: Math.ceil(pass - r.admission) })}
                </p>
              )}
              <button onClick={() => setOpen(isOpen ? null : s.subject_id)} className="mt-3 flex w-full items-center justify-center gap-1 text-xs font-medium text-gray-500">
                {t('vs.details')} <ChevronDown size={14} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
              </button>
              {isOpen && (
                <div className="vs-in mt-2 space-y-3 text-sm">
                  {[1, 2].map((v) => (
                    <div key={v}>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">ВСК {v}</p>
                      <div className="grid grid-cols-4 gap-1 text-center text-xs">
                        {(['current', 'srs', 'sros', 'ctrl'] as const).map((k) => {
                          const val = r ? r[`v${v}_${k}` as keyof ReportRow] as number | null : null
                          return (
                            <div key={k} className="rounded-lg px-1 py-1.5" style={{ background: 'var(--color-bg)' }}>
                              <p className="text-gray-500">{t(`vs.k_${k === 'ctrl' ? 'vsk' : k}` as Key)}</p>
                              <p className="font-bold" style={{ color: tone(val, pass) }}>{fmt(val)}</p>
                            </div>
                          )
                        })}
                      </div>
                      <div className="mt-1 space-y-1">
                        {s.works.filter((w) => w.vsk === v).map((w) => (
                          <div key={w.id} className="flex items-center gap-2 rounded-lg border px-2 py-1" style={{ borderColor: 'var(--color-border)' }}>
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: KIND_COLOR[w.kind] }} />
                            <span className="min-w-0 flex-1 truncate">{t(`vs.k_${w.kind}` as Key)} · {w.title}{w.format ? ` · ${t(`vs.f_${w.format}` as Key)}` : ''}{w.team_work && w.score?.team ? <span className="ml-1 text-xs text-gray-500"><Users size={11} className="inline" /> {w.score.team}</span> : null}</span>
                            {w.due_date && <span className="text-[11px] text-gray-500">{fmtDM(w.due_date + 'T12:00:00+05:00')}</span>}
                            <span className="w-8 text-right font-bold" style={{ color: tone(w.score?.value ?? null, pass) }}>{fmt(w.score?.value ?? null)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
      {subjects.length === 0 && <p className="py-8 text-center text-sm text-gray-400">{t('vs.no_subjects')}</p>}
    </div>
  )
}
