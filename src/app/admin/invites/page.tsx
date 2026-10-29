import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { generateInviteCode, inviteExpiryISO } from '@/lib/inviteCode'
import CopyCodeButton from '@/components/CopyCodeButton'
import { PageIntro, Empty, ROLE_TONE, anim, stagger, one, type One } from '@/components/adminUi'
import { fmtDateTime } from '@/lib/guardTime'
import { KeyRound, Plus } from 'lucide-react'

async function createInvite(formData: FormData) {
  'use server'
  const role = formData.get('role') as string
  const groupId = formData.get('group_id') as string
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  await supabase.from('invite_codes').insert({
    code: generateInviteCode(),
    role,
    group_id: role === 'student' ? groupId || null : null,
    created_by: user?.id,
    expires_at: inviteExpiryISO(),
  })

  revalidatePath('/admin/invites')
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

const FILTERS = [
  { key: '', label: 'Все' },
  { key: 'student', label: 'Студенты' },
  { key: 'teacher', label: 'Преподаватели' },
  { key: 'guard', label: 'Охранники' },
  { key: 'library', label: 'Библиотекари' },
  { key: 'parent', label: 'Родители' },
  { key: 'admin', label: 'Админы' },
]

function statusOf(inv: Invite) {
  if (inv.used_by) {
    return { key: 'used', label: 'Использован', bg: 'var(--tint-neutral)', color: 'var(--color-ink)' }
  }
  if (inv.expires_at && new Date(inv.expires_at) < new Date()) {
    return { key: 'expired', label: 'Истёк', bg: 'var(--tint-red)', color: '#C41230' }
  }
  return { key: 'active', label: 'Активен', bg: 'var(--tint-green)', color: '#15803D' }
}

export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const sp = await searchParams
  const filter = sp.role && sp.role in ROLE_TONE ? sp.role : ''

  const supabase = await createClient()
  const { data: invites } = await supabase
    .from('invite_codes')
    .select('*, groups(name)')
    .order('created_at', { ascending: false })
  const { data: groups } = await supabase.from('groups').select('*').order('name')

  const all = (invites ?? []) as unknown as Invite[]
  const groupList = (groups ?? []) as unknown as { id: string; name: string }[]
  const shown = filter ? all.filter((i) => i.role === filter) : all
  const activeCount = all.filter((i) => statusOf(i).key === 'active').length
  const usedCount = all.filter((i) => statusOf(i).key === 'used').length

  return (
    <div className="max-w-3xl">
      <PageIntro
        icon={KeyRound}
        title="Коды приглашений"
        hint={`${activeCount} активных · ${usedCount} использовано`}
      />

      <form
        action={createInvite}
        className="admin-rise mb-6 space-y-3 rounded-xl border p-4 sm:p-5"
        style={{ ...cardStyle, ...anim(80) }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-sm font-medium">Роль</label>
            <select name="role" required className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              <option value="student">Студент</option>
              <option value="teacher">Преподаватель</option>
              <option value="guard">Охранник</option>
              <option value="library">Библиотекарь</option>
              <option value="admin">Администратор</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-sm font-medium">Группа (только для студентов)</label>
            <select name="group_id" className={inputClass + ' min-h-[44px]'} style={inputStyle}>
              <option value="">— не выбрано —</option>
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
          Сгенерировать код
        </button>
        <p className="text-xs text-gray-500">
          Коды для родителей студенты создают сами, на странице своего профиля.
        </p>
      </form>

      <div className="admin-rise mb-4 flex gap-2 overflow-x-auto pb-1" style={anim(140)}>
        {FILTERS.map((f) => {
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
        <Empty>Кодов пока нет</Empty>
      ) : (
        <div className="admin-rise overflow-hidden rounded-xl border" style={{ ...cardStyle, ...anim(200) }}>
          {shown.map((inv, i) => {
            const tone = ROLE_TONE[inv.role] ?? ROLE_TONE.admin
            const st = statusOf(inv)
            const groupName = one(inv.groups)?.name
            const isNew = st.key === 'active' && Date.now() - new Date(inv.created_at).getTime() < 120000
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
                        Новый
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-gray-500">
                    {tone.label}
                    {groupName ? ` · ${groupName}` : ''}
                    {inv.created_at ? ` · ${fmtDateTime(inv.created_at)}` : ''}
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
