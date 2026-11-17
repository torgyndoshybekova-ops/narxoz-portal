import { requireAdmin } from '@/lib/auth'
import { adminOnly } from '@/lib/adminOnly'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { nowMs } from '@/lib/now'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { generateInviteCode, inviteExpiryISO } from '@/lib/inviteCode'
import CopyCodeButton from '@/components/CopyCodeButton'
import StepUpForm from '@/components/StepUpForm'
import { dbMsg } from '@/lib/dbError'
import { PageIntro, Empty, ROLE_TONE, anim, stagger, one, type One } from '@/components/adminUi'
import { fmtDateTime } from '@/lib/guardTime'
import { KeyRound, Plus } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import type { TFn } from '@/lib/i18n/dict'

async function createInvite(formData: FormData) {
  'use server'
  // сам код создают только администратор и регистратор (дополнительно к правилам базы)
  await requireAdmin(['registrar'])
  const role = formData.get('role') as string
  const groupId = formData.get('group_id') as string
  if (role === 'student' && !groupId) redirect('/admin/invites?err=need_group')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: meRole } = await supabase.from('profiles').select('role').eq('id', user?.id ?? '').single()
  if (meRole?.role === 'registrar' && role !== 'student') redirect('/admin/invites?err=registrar_role')

  const { error } = await supabase.from('invite_codes').insert({
    code: generateInviteCode(),
    role,
    group_id: role === 'student' ? groupId || null : null,
    created_by: user?.id,
    expires_at: inviteExpiryISO(),
  })
  // раньше ошибка терялась молча — теперь показываем её на странице
  if (error) redirect(`/admin/invites?err=${encodeURIComponent(error.message)}`)

  revalidatePath('/admin/invites')
  redirect(`/admin/invites?role=${encodeURIComponent(role)}`)
}

type Invite = {
  id: string
  code: string
  role: string
  used_by: string | null
  expires_at: string | null
  created_at: string
  groups: One<{ name: string }>
}

const FILTERS = (t: TFn) => [
  { key: '', label: t('adm.41') },
  { key: 'student', label: t('adm.42') },
  { key: 'teacher', label: t('adm.43') },
  { key: 'guard', label: t('adm.44') },
  { key: 'library', label: t('adm.45') },
  { key: 'parent', label: t('adm.46') },
  { key: 'director', label: t('role.director') },
  { key: 'deputy', label: t('role.deputy') },
  { key: 'educator', label: t('role.educator') },
  { key: 'registrar', label: t('role.registrar') },
  { key: 'canteen', label: t('role.canteen') },
  { key: 'smm', label: t('role.smm') },
  { key: 'nurse', label: t('role.nurse') },
  { key: 'psychologist', label: t('role.psychologist') },
  { key: 'social_ped', label: t('role.social_ped') },
  { key: 'tech', label: t('role.tech') },
  { key: 'janitor', label: t('role.janitor') },
  { key: 'admin', label: t('adm.47') },
]

function statusOf(inv: Invite, t: TFn) {
  if (inv.used_by) {
    return { key: 'used', label: t('adm.38'), bg: 'var(--tint-neutral)', color: 'var(--color-ink)' }
  }
  if (inv.expires_at && new Date(inv.expires_at) < new Date()) {
    return { key: 'expired', label: t('adm.39'), bg: 'var(--tint-red)', color: '#C41230' }
  }
  return { key: 'active', label: t('adm.40'), bg: 'var(--tint-green)', color: '#15803D' }
}

export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ role?: string; err?: string }> }) {
  await adminOnly(['registrar'])
  const supa0 = await createClient()
  const { data: { user: me0 } } = await supa0.auth.getUser()
  const { data: meP } = await supa0.from('profiles').select('role').eq('id', me0?.id ?? '').single()
  const isRegistrar = meP?.role === 'registrar'
  const { t, lang } = await getI18n()
  const sp = await searchParams
  const filter = sp.role && sp.role in ROLE_TONE(t) ? sp.role : ''

  const supabase = await createClient()
  const { data: invites } = await supabase
    .from('invite_codes')
    .select('*, groups(name)')
    .order('created_at', { ascending: false })
  const { data: groups } = await supabase.from('groups').select('*').order('name')

  const all = (invites ?? []) as unknown as Invite[]
  const groupList = (groups ?? []) as unknown as { id: string; name: string }[]
  const shown = filter ? all.filter((i) => i.role === filter) : all
  const activeCount = all.filter((i) => statusOf(i, t).key === 'active').length
  const usedCount = all.filter((i) => statusOf(i, t).key === 'used').length

  return (
    <div className="max-w-3xl">
      {sp.err && (
        <p className="ai-bad ai-tone mb-4 rounded-xl border px-4 py-3 text-sm">
          {sp.err === 'need_group' ? t('adm.inv_need_group') : sp.err === 'registrar_role' ? t('reg.only_students') : /role_check/.test(sp.err) ? t('adm.inv_role_db') : dbMsg(sp.err, t)}
        </p>
      )}
      <PageIntro
        icon={KeyRound}
        title={t('adm.48')}
        hint={t('adm.49', { activeCount, usedCount })}
      />

      {/* код на «сильную» роль — только после повторного ввода кода из приложения (проверяет и база) */}
      <StepUpForm
        action={createInvite}
        skipIf={{ field: 'role', values: ['student', 'parent'] }}
        className="admin-rise mb-6 space-y-3 rounded-xl border p-4 sm:p-5"
        style={{ ...cardStyle, ...anim(80) }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('adm.50')}</label>
            <select name="role" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              <option value="student">{t('grades.95')}</option>
              {!isRegistrar && <option value="teacher">{t('grades.18')}</option>}
              {!isRegistrar && <option value="guard">{t('adm.3')}</option>}
              {!isRegistrar && <option value="library">{t('adm.4')}</option>}
              {!isRegistrar && <option value="director">{t('role.director')}</option>}
              {!isRegistrar && <option value="deputy">{t('role.deputy')}</option>}
              {!isRegistrar && <option value="educator">{t('role.educator')}</option>}
              {!isRegistrar && <option value="registrar">{t('role.registrar')}</option>}
              {!isRegistrar && <option value="canteen">{t('role.canteen')}</option>}
              {!isRegistrar && <option value="smm">{t('role.smm')}</option>}
              {!isRegistrar && <option value="nurse">{t('role.nurse')}</option>}
              {!isRegistrar && <option value="psychologist">{t('role.psychologist')}</option>}
              {!isRegistrar && <option value="social_ped">{t('role.social_ped')}</option>}
              {!isRegistrar && <option value="tech">{t('role.tech')}</option>}
              {!isRegistrar && <option value="janitor">{t('role.janitor')}</option>}
              {!isRegistrar && <option value="admin">{t('adm.1')}</option>}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-sm font-medium">{t('adm.51')}</label>
            <select name="group_id" className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              <option value="">{t('adm.52')}</option>
              {groupList.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          className={buttonClass + ' inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 sm:w-auto'}
          style={buttonStyle}
        >
          <Plus size={16} />
          {t('adm.53')}
        </button>
        <p className="text-xs text-gray-500">
          {t('adm.54')}
        </p>
      </StepUpForm>

      <div className="admin-rise mb-4 flex gap-2 overflow-x-auto pb-1" style={anim(140)}>
        {FILTERS(t).map((f) => {
          const n = f.key ? all.filter((i) => i.role === f.key).length : all.length
          const active = f.key === filter
          return (
            <Link
              key={f.key || 'all'}
              href={f.key ? `/admin/invites?role=${f.key}` : '/admin/invites'}
              className="whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors"
              style={
                active
                  ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }
                  : { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }
              }
            >
              {f.label} <span className="opacity-70">{n}</span>
            </Link>
          )
        })}
      </div>

      {shown.length === 0 ? (
        <Empty>{t('adm.37')}</Empty>
      ) : (
        <div className="admin-rise overflow-hidden rounded-xl border" style={{ ...cardStyle, ...anim(200) }}>
          {shown.map((inv, i) => {
            const tones = ROLE_TONE(t)
            const tone = tones[inv.role] ?? tones.admin
            const st = statusOf(inv, t)
            const groupName = one(inv.groups)?.name
            const isNew = st.key === 'active' && nowMs() - new Date(inv.created_at).getTime() < 120000
            return (
              <div
                key={inv.id}
                className="admin-row flex flex-wrap items-center gap-3 px-4 py-3"
                style={i > 0 ? { borderTop: '1px solid var(--color-border)', ...stagger(i, 0, 20, 300) } : stagger(i, 0, 20, 300)}
              >
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: tone.bg, color: tone.fg }}
                >
                  <KeyRound size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tracking-wide">{inv.code}</span>
                    {isNew && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                        style={{ background: 'var(--color-primary)', color: '#fff' }}
                      >
                        {t('adm.55')}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-gray-500">
                    {tone.label}
                    {groupName ? ` · ${groupName}` : ''}
                    {inv.created_at ? ` · ${fmtDateTime(inv.created_at, lang)}` : ''}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={{ background: st.bg, color: st.color }}
                >
                  {st.label}
                </span>
                {st.key === 'active' && <CopyCodeButton code={inv.code} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
