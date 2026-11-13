'use client'

import Link from 'next/link'
import { dbMsg } from '@/lib/dbError'
import { Trophy, Users, CalendarCheck, Download, Star, Sparkles } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { downloadCsv } from '@/lib/csv'
import CountUp from '@/components/CountUp'

export type Activity = {
  days: number
  totals: { events: number; checkins: number; active: number; students: number }
  students: { id: string; name: string | null; group: string | null; points: number; events: number }[]
  groups: { id: string; name: string; students: number; points: number; per_student: number; active_pct: number }[]
  events: { id: string; title: string; starts_at: string; points: number; checkins: number; going: number }[]
}

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const medal = ['🥇', '🥈', '🥉']

export default function ActivityView({ data, error, days }: { data: Activity | null; error: string | null; days: number }) {
  const { t } = useI18n()
  if (error || !data) return <div className="p-6"><p className="ai-bad ai-tone rounded-xl border px-4 py-3 text-sm">{t('dir.error')} {error ? `(${dbMsg(error, t)})` : ''}</p></div>

  const activePct = data.totals.students ? Math.round((data.totals.active / data.totals.students) * 100) : 0
  const maxGroup = Math.max(1, ...data.groups.map((g) => g.per_student))
  const cards = [
    { icon: CalendarCheck, label: t('edu.a_events'), value: data.totals.events },
    { icon: Users, label: t('edu.a_checkins'), value: data.totals.checkins },
    { icon: Sparkles, label: t('edu.a_active'), value: activePct, unit: '%' },
    { icon: Trophy, label: t('edu.a_leader'), text: data.groups[0]?.points ? data.groups[0].name : '—' },
  ]

  function exportAll() {
    downloadCsv('aktivnost.csv', [
      [t('edu.c_student'), t('dir.c_group'), t('edu.c_points'), t('edu.c_events')],
      ...data!.students.map((s) => [s.name, s.group, s.points, s.events]),
      [],
      [t('dir.c_group'), t('dir.c_students'), t('edu.c_points'), t('edu.c_per'), t('edu.c_active')],
      ...data!.groups.map((g) => [g.name, g.students, g.points, g.per_student, `${g.active_pct}%`]),
    ])
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><Trophy size={14} /> {t('edu.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('edu.a_title')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('edu.a_sub')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border p-1" style={surface}>
            {[30, 90, 365].map((d) => (
              <Link key={d} href={`/educator/activity?d=${d}`} className="rounded-full px-3 py-1 text-sm font-medium"
                style={d === days ? { background: RED, color: '#fff' } : undefined}>{t(d === 30 ? 'dir.p30' : d === 90 ? 'dir.p90' : 'edu.p365')}</Link>
            ))}
          </div>
          <button onClick={exportAll} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm" style={surface}><Download size={15} /> CSV</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c, i) => (
          <div key={i} className="ai-in rounded-2xl border p-4" style={{ ...surface, animationDelay: `${i * 0.06}s` }}>
            <div className="flex items-center justify-between text-sm text-gray-500">{c.label}<c.icon size={17} style={{ color: RED }} /></div>
            <p className="mt-2 font-display text-3xl font-bold">{c.text ?? <><CountUp value={c.value ?? 0} />{c.unit ?? ''}</>}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* группы */}
        <section className="ai-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><Users size={17} style={{ color: RED }} /> {t('edu.a_groups')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('edu.a_groups_hint')}</p>
          <div className="space-y-2.5">
            {data.groups.map((g, i) => (
              <div key={g.id}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{medal[i] && g.points > 0 ? `${medal[i]} ` : ''}<b>{g.name}</b> <span className="text-xs text-gray-500">· {t('edu.a_active_n', { n: g.active_pct })}</span></span>
                  <span className="shrink-0 font-semibold">{g.per_student} <span className="text-xs font-normal text-gray-500">{t('edu.a_per')}</span></span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                  <div className="h-full rounded-full" style={{ width: `${(g.per_student / maxGroup) * 100}%`, background: i === 0 ? '#d97706' : RED, transition: 'width .8s ease' }} />
                </div>
              </div>
            ))}
            {data.groups.length === 0 && <p className="text-sm text-gray-500">{t('dir.no_data')}</p>}
          </div>
        </section>

        {/* студенты */}
        <section className="ai-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><Star size={17} style={{ color: '#d97706' }} /> {t('edu.a_top')}</h2>
          <p className="mb-3 text-xs text-gray-500">{t('edu.a_top_hint')}</p>
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto">
            {data.students.map((s, i) => (
              <Link key={s.id} href={`/u/${s.id}`} className="chat-row flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: i < 3 ? '#fde68a' : 'var(--color-border)' }}>
                <span className="w-7 text-center">{medal[i] ?? <span className="text-sm font-bold text-gray-400">{i + 1}</span>}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{s.name || '—'}</span>
                  <span className="block text-[11px] text-gray-500">{s.group || '—'} · {t('edu.a_events_n', { n: s.events })}</span>
                </span>
                <span className="shrink-0 font-display text-lg font-bold" style={{ color: '#d97706' }}>{s.points}</span>
              </Link>
            ))}
            {data.students.length === 0 && <p className="text-sm text-gray-500">{t('edu.a_none')}</p>}
          </div>
        </section>
      </div>

      {/* мероприятия */}
      <section className="ai-in rounded-2xl border p-4" style={surface}>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><CalendarCheck size={17} style={{ color: RED }} /> {t('edu.a_ev_title')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500">
              <th className="py-1.5 pr-3 font-medium">{t('edu.c_event')}</th><th className="px-2 font-medium">{t('edu.c_date')}</th>
              <th className="px-2 font-medium">{t('edu.c_points')}</th><th className="px-2 font-medium">{t('edu.c_going')}</th><th className="px-2 font-medium">{t('edu.c_came')}</th>
            </tr></thead>
            <tbody>
              {data.events.map((e) => (
                <tr key={e.id} className="border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <td className="py-2 pr-3"><Link href={`/events#event-${e.id}`} className="hover:underline">{e.title}</Link></td>
                  <td className="px-2 text-gray-500">{fmtDM(e.starts_at)}</td>
                  <td className="px-2">{e.points}</td>
                  <td className="px-2">{e.going}</td>
                  <td className="px-2 font-semibold">{e.checkins}{e.going > 0 && <span className="ml-1 text-xs font-normal text-gray-500">({Math.round((e.checkins / e.going) * 100)}%)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.events.length === 0 && <p className="py-3 text-sm text-gray-500">{t('dir.no_data')}</p>}
        </div>
      </section>
    </div>
  )
}
