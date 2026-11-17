'use client'

import { Suspense, useState } from 'react'
import Sidebar from './Sidebar'
import { Menu, X } from 'lucide-react'
import LogoButton from './LogoButton'
import { useI18n } from '@/lib/i18n/client'
import PresenceBoot from './PresenceBoot'
import ActionToast from './ActionToast'
import StreakCelebration from './StreakCelebration'
import TechNoticeBanner from './TechNoticeBanner'
import StoryViewerHost from './stories/StoryViewerHost'
import AlertOverlay from './AlertOverlay'

type Role = 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library' | 'director' | 'deputy' | 'educator' | 'registrar' | 'canteen' | 'smm' | 'nurse' | 'psychologist' | 'social_ped' | 'tech' | 'janitor'

export default function AppShell({
  children,
  role,
  userName,
  avatarUrl,
}: {
  children: React.ReactNode
  role: Role
  userName: string
  avatarUrl?: string | null
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)

  return (
    <div className="min-h-dvh flex relative">
      <PresenceBoot />
      <div
        className="lg:hidden fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-4 h-14 border-b no-print"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
      >
        <LogoButton />
        <button onClick={() => setOpen(true)} className="p-2" aria-label={t('nav.open_menu')}>
          <Menu size={22} />
        </button>
      </div>

      {open && <div className="lg:hidden fixed inset-0 bg-black/30 z-40" onClick={() => setOpen(false)} />}

      {/* меню на компьютере — ровно в высоту окна и «прилипает»: длинное меню (у администратора) прокручивается внутри,
          а не растягивает страницу (иначе в чате страница съезжала вниз) */}
      <div
        className={`no-print fixed lg:sticky lg:top-0 inset-y-0 left-0 z-50 h-dvh lg:self-start flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="lg:hidden flex justify-end p-3 shrink-0">
          <button onClick={() => setOpen(false)} className="p-1" aria-label={t('nav.close_menu')}>
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <Sidebar role={role} userName={userName} avatarUrl={avatarUrl} />
        </div>
      </div>

      <main className="flex-1 min-w-0 overflow-y-auto pt-14 lg:pt-0 relative z-10">
        {/* «известная проблема» от IT-техника — у всех сверху */}
        <TechNoticeBanner />
        <div className="page-enter">{children}</div>
        <Suspense fallback={null}><ActionToast /></Suspense>
        <StreakCelebration />
        {/* просмотр сторис — открывается из ленты «Мероприятий» и по кольцу у аватара */}
        <StoryViewerHost />
        {/* тревога (пожар, землетрясение…) — экран поверх всего у всех пользователей */}
        <AlertOverlay role={role} />
      </main>
    </div>
  )
}
