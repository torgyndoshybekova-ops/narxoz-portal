import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import FeedbackButton from '@/components/FeedbackButton'
import { getI18n } from '@/lib/i18n/server'
import { fmtDayMonth, fmtHM } from '@/lib/i18n/units'
import { Bug, Lightbulb, MessageCircle, MessageSquareReply } from 'lucide-react'
import { RP_TONE, type Report } from '@/lib/feedbackReports'

// «Мои обращения»: что пользователь отправил и что с этим сейчас
export default async function MyReportsPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const { data } = await supabase
    .from('feedback_reports')
    .select('id, kind, message, page, status, admin_note, created_at, updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50)
  const rows = (data || []) as Report[]
  const icon = { bug: Bug, idea: Lightbulb, other: MessageCircle }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold">{t('rp.mine')}</h1>
            <p className="text-sm text-gray-500">{t('rp.mine_sub')}</p>
          </div>
          <FeedbackButton variant="button" />
        </div>

        {!rows.length ? (
          <p className="rounded-xl border px-4 py-10 text-center text-sm text-gray-500" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>{t('rp.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => {
              const Icon = icon[r.kind] ?? MessageCircle
              const d = new Date(r.created_at)
              return (
                <li key={r.id} className="rounded-xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs text-gray-500">
                    <span className="flex items-center gap-1.5"><Icon size={14} /> {t(`rp.k_${r.kind}`)} · {fmtDayMonth(d, lang)}, {fmtHM(r.created_at)}</span>
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${RP_TONE[r.status]}`}>{t(`rp.s_${r.status}`)}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm">{r.message}</p>
                  {r.admin_note && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--color-bg)' }}>
                      <MessageSquareReply size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--color-primary)' }} />
                      <span><b>{t('rp.answer')}:</b> {r.admin_note}</span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </AppShell>
  )
}
