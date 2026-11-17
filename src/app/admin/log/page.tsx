import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { cardStyle } from '@/components/adminStyles'
import { fmtDateTime } from '@/lib/guardTime'
import { PageIntro, Empty } from '@/components/adminUi'
import { ScrollText } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { TFn, Key } from '@/lib/i18n/dict'

const TABLES = (t: TFn): Record<string, string> => ({
  grades: t('grades.24'),
  attendance: t('grades.69'),
  lessons: t('log.1'),
  teacher_subjects: t('adm.23'),
  invite_codes: t('adm.48'),
  groups: t('adm.20'),
  profiles: t('log.2'),
  med_certificates: t('log.t_med'),
  announcements: t('log.t_ann'),
  emergency_alerts: t('log.t_alert'),
})
const ACTION = (t: TFn): Record<string, { label: string; color: string }> => ({
  INSERT: { label: t('log.3'), color: '#2E7D32' },
  UPDATE: { label: t('log.4'), color: '#B45309' },
  DELETE: { label: t('log.5'), color: '#C62828' },
  EXPORT: { label: t('log.a_export'), color: '#7C3AED' },
  VIEW: { label: t('log.a_view'), color: '#2563EB' },
})
const ROLE = (t: TFn): Record<string, string> => ({
  admin: t('log.6'), teacher: t('log.7'), student: t('log.8'), parent: t('log.9'), guard: t('log.10'), library: t('log.11'), director: t('role.director'), deputy: t('role.deputy'), educator: t('role.educator'), registrar: t('role.registrar'), canteen: t('role.canteen'), smm: t('role.smm'), nurse: t('role.nurse'), psychologist: t('role.psychologist'), social_ped: t('role.social_ped'), tech: t('role.tech'), janitor: t('role.janitor'),
})

type Row = {
  id: number
  at: string
  actor_role: string | null
  table_name: string
  action: string
  details: Record<string, unknown> | null
  profiles: { full_name: string | null; email: string } | { full_name: string | null; email: string }[] | null
}

// списки (например, id студентов при просмотре медсправок) показываем числом, а не простынёй идентификаторов
const val = (v: unknown) => (v === null || v === undefined ? '—' : Array.isArray(v) ? `[${v.length}]` : typeof v === 'object' ? JSON.stringify(v) : String(v))
// технические идентификаторы человеку ничего не говорят
const hidden = (k: string) => k === 'id' || k.endsWith('_id')

function describe(r: Row, t: TFn) {
  const d = r.details ?? {}
  if (r.action === 'UPDATE') {
    return Object.entries(d)
      .filter(([k]) => !hidden(k) || k === 'role')
      .map(([k, v]) => {
        const c = v as { from?: unknown; to?: unknown }
        return `${k}: ${val(c.from)} → ${val(c.to)}`
      })
      .join('; ') || t('log.12')
  }
  return Object.entries(d)
    .filter(([k, v]) => !hidden(k) && v !== null && v !== '')
    .map(([k, v]) => `${k}=${val(v)}`)
    .join(', ')
}

// быстрые фильтры: выгрузки, медданные, рассылки, смена ролей
const FOCUS = ['export', 'med', 'broadcast', 'roles'] as const
type Focus = (typeof FOCUS)[number]

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ t?: string; f?: string }> }) {
  await adminOnly()
  const { t, lang } = await getI18n()
  const { t: tbl, f } = await searchParams
  const focus = FOCUS.includes(f as Focus) ? (f as Focus) : null
  const supabase = await createClient()

  let q = supabase
    .from('audit_log')
    .select('id, at, actor_role, table_name, action, details, profiles!audit_log_actor_id_fkey(full_name, email)')
    .order('at', { ascending: false })
    .limit(200)
  if (focus === 'export') q = q.eq('action', 'EXPORT')
  else if (focus === 'med') q = q.eq('table_name', 'med_certificates')
  else if (focus === 'broadcast') q = q.in('table_name', ['announcements', 'emergency_alerts'])
  else if (focus === 'roles') q = q.eq('table_name', 'profiles')
  else if (tbl && TABLES(t)[tbl]) q = q.eq('table_name', tbl)
  const { data, error } = await q
  const rows = (data || []) as unknown as Row[]

  return (
    <div className="max-w-4xl space-y-4">
      <PageIntro icon={ScrollText} title={t('log.13')} hint={t('log.14')} />

      <div className="flex gap-2 flex-wrap">
        {FOCUS.map((k) => {
          const active = focus === k
          return (
            <Link key={k} href={`/admin/log?f=${k}`} className="px-3 py-1.5 rounded-full text-xs font-semibold border"
              style={{ borderColor: active ? '#7C3AED' : 'var(--color-border)', background: active ? '#7C3AED' : 'var(--color-surface)', color: active ? '#fff' : undefined }}>
              {t(`log.f_${k}` as Key)}
            </Link>
          )
        })}
      </div>

      <div className="flex gap-2 flex-wrap">
        {[['', t('adm.41')], ...Object.entries(TABLES(t))].map(([k, label]) => {
          const active = !focus && ((tbl ?? '') === k || (!tbl && k === '') || (tbl && !TABLES(t)[tbl] && k === ''))
          return (
            <Link
              key={k || 'all'}
              href={k ? `/admin/log?t=${k}` : '/admin/log'}
              className="px-3 py-1.5 rounded-full text-xs font-medium border"
              style={{
                borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                background: active ? 'var(--color-primary)' : 'var(--color-surface)',
                color: active ? '#fff' : undefined,
              }}
            >
              {label}
            </Link>
          )
        })}
      </div>

      {error && <p className="text-sm text-red-700">{t('log.15', { message: error.message })}</p>}
      {!error && rows.length === 0 && <Empty>{t('log.16')}</Empty>}

      <div className="space-y-2">
        {rows.map((r) => {
          const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
          const a = ACTION(t)[r.action] ?? { label: r.action, color: '#6b7280' }
          return (
            <div key={r.id} className="rounded-lg border px-4 py-3 text-sm" style={cardStyle}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{TABLES(t)[r.table_name] ?? r.table_name}</span>
                <span className="text-xs font-medium" style={{ color: a.color }}>{a.label}</span>
                <span className="text-xs text-gray-500 ml-auto">{fmtDateTime(r.at, lang)}</span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {p?.full_name || p?.email || t('log.17')}{r.actor_role ? ` · ${ROLE(t)[r.actor_role] ?? r.actor_role}` : ''}
              </p>
              {describe(r, t) && <p className="text-xs mt-1.5 break-words" style={{ color: '#5F5B56' }}>{describe(r, t)}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
