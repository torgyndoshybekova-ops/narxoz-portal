import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { cardStyle } from '@/components/adminStyles'
import { fmtDateTime } from '@/lib/guardTime'
import { PageIntro, Empty } from '@/components/adminUi'
import { ScrollText } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'

const TABLES = (t: TFn): Record<string, string> => ({
  grades: t('grades.24'),
  attendance: t('grades.69'),
  lessons: t('log.1'),
  teacher_subjects: t('adm.23'),
  invite_codes: t('adm.48'),
  groups: t('adm.20'),
  profiles: t('log.2'),
})
const ACTION = (t: TFn): Record<string, { label: string; color: string }> => ({
  INSERT: { label: t('log.3'), color: '#2E7D32' },
  UPDATE: { label: t('log.4'), color: '#B45309' },
  DELETE: { label: t('log.5'), color: '#C62828' },
})
const ROLE = (t: TFn): Record<string, string> => ({
  admin: t('log.6'), teacher: t('log.7'), student: t('log.8'), parent: t('log.9'), guard: t('log.10'), library: t('log.11'), director: t('role.director'), deputy: t('role.deputy'), educator: t('role.educator'), registrar: t('role.registrar'), canteen: t('role.canteen'), smm: t('role.smm'), nurse: t('role.nurse'), psychologist: t('role.psychologist'), social_ped: t('role.social_ped'), tech: t('role.tech'),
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

const val = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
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

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  await adminOnly()
  const { t, lang } = await getI18n()
  const { t: tbl } = await searchParams
  const supabase = await createClient()

  let q = supabase
    .from('audit_log')
    .select('id, at, actor_role, table_name, action, details, profiles!audit_log_actor_id_fkey(full_name, email)')
    .order('at', { ascending: false })
    .limit(200)
  if (tbl && TABLES(t)[tbl]) q = q.eq('table_name', tbl)
  const { data, error } = await q
  const rows = (data || []) as unknown as Row[]

  return (
    <div className="max-w-4xl space-y-4">
      <PageIntro icon={ScrollText} title={t('log.13')} hint={t('log.14')} />

      <div className="flex gap-2 flex-wrap">
        {[['', t('adm.41')], ...Object.entries(TABLES(t))].map(([k, label]) => {
          const active = (tbl ?? '') === k || (!tbl && k === '') || (tbl && !TABLES(t)[tbl] && k === '')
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
