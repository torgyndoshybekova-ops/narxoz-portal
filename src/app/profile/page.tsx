import { requireActionRole } from '@/lib/actionRole'
import { done, failed } from '@/lib/feedback'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import AppShell from '@/components/AppShell'
import ProfileForm from './ProfileForm'
import AboutForm from '@/components/AboutForm'
import AccountSettingsForm from '@/components/AccountSettingsForm'
import StreakCard from '@/components/StreakCard'
import TelegramCard, { type TgLink } from '@/components/TelegramCard'
import PushCard from '@/components/PushCard'
import SecurityCard from '@/components/SecurityCard'
import InstallCard from '@/components/InstallCard'
import SplashReplayCard from '@/components/SplashReplayCard'
import PortalRobot from '@/components/PortalRobot'
import { canUseAi } from '@/lib/aiRoles'
import { robotFeed } from '@/lib/robotFeed'
import RobotStyleCard from '@/components/RobotStyleCard'
import ProfileSection from '@/components/ProfileSection'
import CopyCodeButton from '@/components/CopyCodeButton'
import BackgroundSelector from '@/components/BackgroundSelector'
import { normalizeSettings, normalizeType } from '@/lib/background'
import { generateInviteCode, inviteExpiryISO } from '@/lib/inviteCode'
import { UserPlus, KeyRound, TrendingUp } from 'lucide-react'
import GradeBadge from '@/components/GradeBadge'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { getI18n } from '@/lib/i18n/server'
import { Languages } from 'lucide-react'

async function inviteParent() {
  'use server'
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/profile', ['student'])

  const { error } = await supabase.from('invite_codes').insert({
    code: generateInviteCode(),
    role: 'parent',
    student_id: user.id,
    created_by: user.id,
    expires_at: inviteExpiryISO(),
  })

  if (error) failed('/profile', error.message)

  revalidatePath('/profile')
  done('/profile', 'fb.invite_created')
}

export default async function ProfilePage() {
  const { t, tp, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')

  const isStudent = profile.role === 'student'
  const none = Promise.resolve({ data: null })
  // запросы друг от друга не зависят — отправляем разом, а не по очереди (страница открывается быстрее)
  const [{ data: tgLink }, { data: mfaRequired }, { data: about }, { data: linkedParents }, { data: pendingInvite }, { data: grades }, feed] = await Promise.all([
    supabase
      .from('telegram_links')
      .select('username, enabled, detailed, morning, reminders, quiet_from, quiet_to, muted, lang')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase.rpc('mfa_my_required'),
    supabase.from('profile_about').select('bio, visibility, show_activity, show_online').eq('id', user.id).maybeSingle(),
    // родителей может быть двое (мама и папа) — берём всех, а не «ровно одного»
    isStudent ? supabase.from('profiles').select('full_name, email').eq('child_id', user.id).eq('role', 'parent').order('full_name') : none,
    isStudent
      ? supabase
          .from('invite_codes')
          .select('code')
          .eq('student_id', user.id)
          .eq('role', 'parent')
          .is('used_by', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : none,
    isStudent ? supabase.from('grades').select('value').eq('student_id', user.id) : none,
    robotFeed(supabase, profile, t, lang, { page: 'profile' }),
  ])
  // имя бота — не секрет (токен хранится только у процесса бота)
  const tgBot = process.env.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, '') || null

  let parentSection = null
  let statsSection = null

  if (isStudent) {
    parentSection = (
      <div className="rounded-md border p-5 space-y-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
            <UserPlus size={18} />
          </div>
          <div>
            <h2 className="font-medium text-sm">{t('profile.parent_title')}</h2>
            <p className="text-xs text-gray-500">{t('profile.parent_desc')}</p>
          </div>
        </div>

        {(linkedParents?.length ?? 0) > 0 && (
          <p className="text-sm text-gray-600 pl-11">
            {t('profile.parent_linked')} <span className="font-medium">{linkedParents!.map((p) => p.full_name || p.email).join(', ')}</span>
          </p>
        )}
        {(linkedParents?.length ?? 0) >= 2 ? null : pendingInvite ? (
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
              {(linkedParents?.length ?? 0) > 0 ? t('profile.parent_generate_2') : t('profile.parent_generate')}
            </button>
          </form>
        )}
      </div>
    )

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
          <p className="text-xs text-gray-500">{t('profile.avg')}</p>
          {avg !== null ? (
            <div className="mt-1">
              <GradeBadge value={avg} />
            </div>
          ) : (
            <p className="text-sm text-gray-400 mt-1">{t('profile.no_grades')}</p>
          )}
        </div>
        <p className="text-xs text-gray-400 shrink-0">{values.length} {tp('unit.grade', values.length)}</p>
      </div>
    )
  }

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="p-5 sm:p-8 max-w-lg space-y-6">
        <PortalRobot mode="stroll" ai={canUseAi(profile.role)} feed={feed} />
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('profile.title')}</h1>
          <p className="text-gray-500 mt-1 text-sm">{t('profile.subtitle')}</p>
        </div>

        <ProfileForm
          userId={user.id}
          fullName={profile.full_name || ''}
          role={profile.role}
          avatarUrl={profile.avatar_url}
        />

        {statsSection}
        <StreakCard streak={profile.streak_count || 0} longest={profile.longest_streak || 0} />
        {parentSection}

        {/* остальные настройки свёрнуты по разделам, чтобы профиль не утомлял */}
        <div className="space-y-3">
          <ProfileSection id="privacy" icon="eye" title={t('psec.privacy')} hint={t('psec.privacy_hint')}>
            <AboutForm
              userId={user.id}
              initialBio={about?.bio ?? ''}
              initialVisibility={(about?.visibility as 'college' | 'group' | 'private') ?? 'college'}
              initialShowActivity={about?.show_activity ?? true}
              initialShowOnline={about?.show_online ?? true}
            />
          </ProfileSection>

          <ProfileSection id="look" icon="palette" title={t('psec.look')} hint={t('psec.look_hint')} anchors={['robot-style']}>
            <div
              className="rounded-md border p-5 flex items-center gap-3 flex-wrap justify-between"
              style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}>
                  <Languages size={18} />
                </div>
                <div>
                  <h2 className="font-medium text-sm">{t('lang.title')}</h2>
                  <p className="text-xs text-gray-500">{t('lang.desc')}</p>
                </div>
              </div>
              <LanguageSwitcher />
            </div>
            {/* Блок выбора фона профиля и портала */}
            <BackgroundSelector
              userId={user.id}
              initialBg={normalizeType(profile.chat_background)}
              initialSettings={normalizeSettings(profile.bg_settings)}
            />
            <RobotStyleCard />
            <SplashReplayCard />
          </ProfileSection>

          <ProfileSection id="notify" icon="bell" title={t('psec.notify')} hint={t('psec.notify_hint')} anchors={['telegram']}>
            <TelegramCard userId={user.id} bot={tgBot} initial={(tgLink as TgLink | null) ?? null} />
            <PushCard />
            <InstallCard />
          </ProfileSection>

          <ProfileSection id="security" icon="shield" title={t('psec.security')} hint={t('psec.security_hint')} anchors={['security']} defaultOpen={mfaRequired === true}>
            <SecurityCard required={mfaRequired === true} />
            <AccountSettingsForm userId={user.id} initialName={profile.full_name || ''} />
          </ProfileSection>
        </div>
      </div>
    </AppShell>
  )
}
