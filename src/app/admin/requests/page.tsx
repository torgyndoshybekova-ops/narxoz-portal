import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDateTime } from '@/lib/guardTime'
import { MessageCircle } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'

type Req = {
  id: string
  user_id: string
  subject: string
  body: string
  status: string
  created_at: string
  profiles: { full_name: string | null; email: string; role: string } | { full_name: string | null; email: string; role: string }[] | null
}

const roleName = (t: TFn): Record<string, string> => ({ student: t('grades.95'), parent: t('adm.2') })

export default async function AdminRequestsPage() {
  await adminOnly(['registrar'])
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data } = await supabase
    .from('admin_requests')
    .select('id, user_id, subject, body, status, created_at, profiles!admin_requests_user_id_fkey(full_name, email, role)')
    .order('created_at', { ascending: false })
    .limit(100)

  const rows = (data || []) as unknown as Req[]
  const open = rows.filter((r) => r.status === 'new')
  const done = rows.filter((r) => r.status !== 'new')

  function card(r: Req) {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    return (
      <div key={r.id} className="rounded-lg border p-4 space-y-2" style={cardStyle}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-sm">{r.subject}</p>
            <p className="text-xs text-gray-500">
              {p?.full_name || p?.email || '—'} · {roleName(t)[p?.role || ''] || p?.role} · {fmtDateTime(r.created_at, lang)}
            </p>
          </div>
          {r.status === 'new' ? (
            <Link
              href={`/messages/dm/${r.user_id}`}
              className={`${buttonClass} shrink-0 inline-flex items-center gap-1.5`}
              style={buttonStyle}
            >
              <MessageCircle size={14} /> {t('adm.80')}
            </Link>
          ) : (
            <span className="text-xs text-gray-400 shrink-0">{t('adm.81')}</span>
          )}
        </div>
        <p className="text-sm whitespace-pre-wrap">{r.body}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold">{t('adm.82')}</h2>
        <p className="text-sm text-gray-500">{t('adm.83')}</p>
      </div>
      <section className="space-y-3">
        <h3 className="text-sm font-medium text-gray-500">{t('adm.84', { length: open.length })}</h3>
        {open.length ? open.map(card) : <p className="text-sm text-gray-400">{t('adm.85')}</p>}
      </section>
      {done.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-medium text-gray-500">{t('adm.86')}</h3>
          {done.map(card)}
        </section>
      )}
    </div>
  )
}
