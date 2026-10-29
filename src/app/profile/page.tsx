import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import AppShell from '@/components/AppShell'
import ProfileForm from './ProfileForm'
import AccountSettingsForm from '@/components/AccountSettingsForm'
import StreakCard from '@/components/StreakCard'
import CopyCodeButton from '@/components/CopyCodeButton'
import BackgroundSelector, { BackgroundType } from '@/components/BackgroundSelector'
import { generateInviteCode, inviteExpiryISO } from '@/lib/inviteCode'
import { UserPlus, KeyRound, TrendingUp } from 'lucide-react'
import GradeBadge from '@/components/GradeBadge'

async function inviteParent() {
  'use server'
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { error } = await supabase.from('invite_codes').insert({
    code: generateInviteCode(),
    role: 'parent',
    student_id: user.id,
    created_by: user.id,
    expires_at: inviteExpiryISO(),
  })

  if (error) {
    console.error('Ошибка создания кода для родителя:', error.message, error.details, error.hint)
  }

  revalidatePath('/profile')
}

export default async function ProfilePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  let parentSection = null
  let statsSection = null

  if (profile.role === 'student') {
    const { data: linkedParent } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('child_id', user.id)
      .maybeSingle()

    const { data: pendingInvite } = await supabase
      .from('invite_codes')
      .select('code')
      .eq('student_id', user.id)
      .eq('role', 'parent')
      .is('used_by', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    parentSection = (
      <div className="rounded-md border p-5 space-y-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
            <UserPlus size={18} />
          </div>
          <div>
            <h2 className="font-medium text-sm">Родительский доступ</h2>
            <p className="text-xs text-gray-500">Родитель сможет видеть ваши оценки, расписание и сообщения от преподавателей.</p>
          </div>
        </div>

        {linkedParent ? (
          <p className="text-sm text-gray-600 pl-11">
            Привязан родитель: <span className="font-medium">{linkedParent.full_name || linkedParent.email}</span>
          </p>
        ) : pendingInvite ? (
          <div className="flex items-center gap-3 pl-11">
            <span className="font-mono text-sm flex items-center gap-1.5">
              <KeyRound size={14} className="text-gray-400" />
              {pendingInvite.code}
            </span>
            <CopyCodeButton code={pendingInvite.code} />
          </div>
        ) : (
          <form action={inviteParent} className="pl-11">
            <button
              className="text-white px-4 py-2 rounded-md text-sm font-medium"
              style={{ background: 'var(--color-primary)' }}
            >
              Сгенерировать код для родителя
            </button>
          </form>
        )}
      </div>
    )

    const { data: grades } = await supabase.from('grades').select('value').eq('student_id', user.id)
    const values = (grades || []).map((g) => g.value).filter((v) => v !== null)
    const avg = values.length > 0 ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10 : null

    statsSection = (
      <div
        className="rounded-md border p-5 flex items-center gap-4"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
          <TrendingUp size={18} />
        </div>
        <div className="flex-1">
          <p className="text-xs text-gray-500">Средний балл</p>
          {avg !== null ? (
            <div className="mt-1">
              <GradeBadge value={avg} />
            </div>
          ) : (
            <p className="text-sm text-gray-400 mt-1">Оценок пока нет</p>
          )}
        </div>
        <p className="text-xs text-gray-400 shrink-0">{values.length} {values.length === 1 ? 'оценка' : 'оценок'}</p>
      </div>
    )
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-lg space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Мой профиль</h1>
          <p className="text-gray-500 mt-1 text-sm">Загрузите фото — оно будет видно в контактах и чате.</p>
        </div>

        <ProfileForm
          userId={user.id}
          fullName={profile.full_name || ''}
          role={profile.role}
          avatarUrl={profile.avatar_url}
        />

        <StreakCard streak={profile.streak_count || 0} longest={profile.longest_streak || 0} />

        {/* Блок выбора фона профиля и портала */}
        <BackgroundSelector
          userId={user.id}
          initialBg={(profile.chat_background as BackgroundType) || 'narxoz-x'}
        />

        {statsSection}

        <AccountSettingsForm userId={user.id} initialName={profile.full_name || ''} />

        {parentSection}
      </div>
    </AppShell>
  )
}
