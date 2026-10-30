import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { cardStyle } from '@/components/adminStyles'
import { fmtDateTime } from '@/lib/guardTime'
import { PageIntro, Empty } from '@/components/adminUi'
import { ScrollText } from 'lucide-react'

const TABLES: Record<string, string> = {
  grades: 'Оценки',
  attendance: 'Посещаемость',
  lessons: 'Уроки',
  teacher_subjects: 'Назначения',
  invite_codes: 'Коды приглашений',
  groups: 'Группы',
  profiles: 'Профили и роли',
}
const ACTION: Record<string, { label: string; color: string }> = {
  INSERT: { label: 'создано', color: '#2E7D32' },
  UPDATE: { label: 'изменено', color: '#B45309' },
  DELETE: { label: 'удалено', color: '#C62828' },
}
const ROLE: Record<string, string> = {
  admin: 'админ', teacher: 'преподаватель', student: 'студент', parent: 'родитель', guard: 'охрана', library: 'библиотека',
}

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

function describe(r: Row) {
  const d = r.details ?? {}
  if (r.action === 'UPDATE') {
    return Object.entries(d)
      .filter(([k]) => !hidden(k) || k === 'role')
      .map(([k, v]) => {
        const c = v as { from?: unknown; to?: unknown }
        return `${k}: ${val(c.from)} → ${val(c.to)}`
      })
      .join('; ') || 'изменены служебные поля'
  }
  return Object.entries(d)
    .filter(([k, v]) => !hidden(k) && v !== null && v !== '')
    .map(([k, v]) => `${k}=${val(v)}`)
    .join(', ')
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams
  const supabase = await createClient()

  let q = supabase
    .from('audit_log')
    .select('id, at, actor_role, table_name, action, details, profiles!audit_log_actor_id_fkey(full_name, email)')
    .order('at', { ascending: false })
    .limit(200)
  if (t && TABLES[t]) q = q.eq('table_name', t)
  const { data, error } = await q
  const rows = (data || []) as unknown as Row[]

  return (
    <div className="max-w-4xl space-y-4">
      <PageIntro icon={ScrollText} title="Журнал действий" hint="Последние 200 записей. Журнал пишется автоматически, его нельзя изменить из интерфейса." />

      <div className="flex gap-2 flex-wrap">
        {[['', 'Все'], ...Object.entries(TABLES)].map(([k, label]) => {
          const active = (t ?? '') === k || (!t && k === '') || (t && !TABLES[t] && k === '')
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

      {error && <p className="text-sm text-red-700">Не удалось загрузить журнал: {error.message}</p>}
      {!error && rows.length === 0 && <Empty>Записей пока нет.</Empty>}

      <div className="space-y-2">
        {rows.map((r) => {
          const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
          const a = ACTION[r.action]
          return (
            <div key={r.id} className="rounded-lg border px-4 py-3 text-sm" style={cardStyle}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{TABLES[r.table_name] ?? r.table_name}</span>
                <span className="text-xs font-medium" style={{ color: a.color }}>{a.label}</span>
                <span className="text-xs text-gray-500 ml-auto">{fmtDateTime(r.at, lang)}</span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {p?.full_name || p?.email || 'система'}{r.actor_role ? ` · ${ROLE[r.actor_role] ?? r.actor_role}` : ''}
              </p>
              {describe(r) && <p className="text-xs mt-1.5 break-words" style={{ color: '#5F5B56' }}>{describe(r)}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
