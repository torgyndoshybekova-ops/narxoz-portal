'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { dropPushForThisDevice } from '@/lib/pushCleanup'
import { useI18n } from '@/lib/i18n/client'
import type { Key as I18nKey } from '@/lib/i18n/dict'
import LogoButton from './LogoButton'
import Avatar from './Avatar'
import NotificationBell from './NotificationBell'
import SidebarBackground from './SidebarBackground'
import { LayoutDashboard, GraduationCap, Users, MessageSquare, Settings, LogOut, CalendarDays, Key, ClipboardList, ClipboardCheck, BookOpenCheck, Award, FileText, History as HistoryIcon, Sparkles, BookMarked, PartyPopper, Bot, BarChart3, School, HeartHandshake, IdCard, Inbox, ShieldCheck, Trophy, LifeBuoy, NotebookPen, UtensilsCrossed, ChefHat, ShoppingBag, ListChecks, BookText, Megaphone, Siren, HeartPulse, FileHeart, Brain, HandHeart, Activity, Wrench, Building2, ShieldAlert, NotebookTabs, Briefcase, BadgeCheck, MessageSquareWarning, BrushCleaning } from 'lucide-react'
import FeedbackButton from '@/components/FeedbackButton'

type Role = 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library' | 'director' | 'deputy' | 'educator' | 'registrar' | 'canteen' | 'smm' | 'nurse' | 'psychologist' | 'social_ped' | 'tech' | 'janitor'

const baseNavItems = [
  { href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/schedule', label: 'nav.schedule', icon: CalendarDays },
  { href: '/grades', label: 'nav.grades', icon: GraduationCap },
  { href: '/attendance', label: 'nav.attendance', icon: ClipboardCheck },
  { href: '/homework', label: 'nav.homework', icon: BookOpenCheck },
  { href: '/grades/vsk', label: 'nav.vsk', icon: ListChecks },
  { href: '/grades/finals', label: 'nav.finals', icon: Award },
  { href: '/grades/record', label: 'nav.record', icon: NotebookTabs },
  { href: '/grades/appeals', label: 'nav.appeals', icon: MessageSquareWarning },
  { href: '/practice', label: 'nav.practice', icon: Briefcase },
  { href: '/portfolio', label: 'nav.portfolio', icon: BadgeCheck },
  { href: '/grades/history', label: 'nav.history', icon: HistoryIcon },
  { href: '/praises', label: 'nav.praises', icon: Sparkles },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/coursework', label: 'nav.coursework', icon: BookText },
  { href: '/thesis', label: 'nav.thesis', icon: FileText },
  { href: '/ai', label: 'nav.ai', icon: Bot },
  { href: '/library', label: 'nav.library', icon: BookMarked },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

// родитель: всё о ребёнке — на одной странице «Мой ребёнок»; подробные разделы открываются оттуда
const parentNavItems = [
  { href: '/child', label: 'nav.child', icon: HeartHandshake },
  { href: '/grades/record', label: 'nav.record', icon: NotebookTabs },
  { href: '/grades/appeals', label: 'nav.appeals', icon: MessageSquareWarning },
  { href: '/practice', label: 'nav.practice', icon: Briefcase },
  { href: '/portfolio', label: 'nav.portfolio', icon: BadgeCheck },
  { href: '/schedule', label: 'nav.schedule', icon: CalendarDays },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const guardNavItems = [
  { href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/guard/keys', label: 'nav.keys', icon: Key },
  { href: '/guard/shift', label: 'nav.shift', icon: ClipboardList },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const directorNavItems = [
  { href: '/director', label: 'nav.director', icon: BarChart3 },
  { href: '/deputy/control', label: 'nav.control', icon: ShieldCheck },
  { href: '/grades/record', label: 'nav.record', icon: NotebookTabs },
  { href: '/portfolio', label: 'nav.portfolio', icon: BadgeCheck },
  { href: '/educator/activity', label: 'nav.edu_activity', icon: Trophy },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const deputyNavItems = [
  { href: '/director', label: 'nav.director', icon: BarChart3 },
  { href: '/deputy/control', label: 'nav.control', icon: ShieldCheck },
  { href: '/admin/schedule', label: 'nav.academic', icon: School },
  { href: '/schedule', label: 'nav.schedule', icon: CalendarDays },
  { href: '/grades', label: 'nav.grades', icon: GraduationCap },
  { href: '/attendance', label: 'nav.attendance', icon: ClipboardCheck },
  { href: '/grades/vsk', label: 'nav.vsk', icon: ListChecks },
  { href: '/grades/finals', label: 'nav.finals', icon: Award },
  { href: '/grades/record', label: 'nav.record', icon: NotebookTabs },
  { href: '/grades/appeals', label: 'nav.appeals', icon: MessageSquareWarning },
  { href: '/practice', label: 'nav.practice', icon: Briefcase },
  { href: '/portfolio', label: 'nav.portfolio', icon: BadgeCheck },
  { href: '/coursework', label: 'nav.coursework', icon: BookText },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const educatorNavItems = [
  { href: '/director', label: 'nav.director', icon: BarChart3 },
  { href: '/educator/activity', label: 'nav.edu_activity', icon: Trophy },
  { href: '/portfolio', label: 'nav.portfolio', icon: BadgeCheck },
  { href: '/educator/cases', label: 'nav.edu_cases', icon: LifeBuoy },
  { href: '/educator/curator', label: 'nav.edu_curator', icon: NotebookPen },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/praises', label: 'nav.praises', icon: Sparkles },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const canteenNavItems = [
  { href: '/canteen/orders', label: 'nav.canteen_orders', icon: ShoppingBag },
  { href: '/canteen/manage', label: 'nav.canteen_manage', icon: ChefHat },
  { href: '/canteen', label: 'nav.canteen', icon: UtensilsCrossed },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
]

// медпункт и служба поддержки
const nurseNavItems = [
  { href: '/nurse/calls', label: 'nav.nurse_calls', icon: Siren },
  { href: '/nurse/certs', label: 'nav.nurse_certs', icon: FileHeart },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]
const psychNavItems = [
  { href: '/psych', label: 'nav.psych', icon: Brain },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]
// IT-техник: заявки, кабинеты и техника, объявления о сбоях, сводка
const techNavItems = [
  { href: '/tech', label: 'nav.tech', icon: Wrench },
  { href: '/tech/rooms', label: 'nav.tech_rooms', icon: Building2 },
  { href: '/tech/notices', label: 'nav.tech_notices', icon: Megaphone },
  { href: '/tech/summary', label: 'nav.tech_summary', icon: BarChart3 },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]
const janitorNavItems = [
  { href: '/janitor', label: 'nav.janitor', icon: BrushCleaning },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]
const socialNavItems = [
  { href: '/social', label: 'nav.social', icon: HandHeart },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const smmNavItems = [
  { href: '/events?tab=news', label: 'nav.smm', icon: Megaphone },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/contacts', label: 'nav.contacts', icon: Users },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const registrarNavItems = [
  { href: '/admin/invites', label: 'nav.registrar', icon: IdCard },
  { href: '/admin/groups', label: 'nav.groups', icon: Users },
  { href: '/admin/requests', label: 'nav.requests', icon: Inbox },
  { href: '/contacts', label: 'nav.contacts', icon: HeartHandshake },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

const libraryNavItems = [
  { href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/events', label: 'nav.events', icon: PartyPopper },
  { href: '/library', label: 'nav.library', icon: BookMarked },
  { href: '/messages', label: 'nav.messages', icon: MessageSquare },
]

export default function Sidebar({
  role,
  userName,
  avatarUrl,
}: {
  role: Role
  userName: string
  avatarUrl?: string | null
}) {
  const pathname = usePathname()
  const { t } = useI18n()

  const navItems =
    role === 'parent' ? [...parentNavItems] :
    role === 'guard' ? [...guardNavItems] :
    role === 'library' ? [...libraryNavItems] :
    role === 'director' ? [...directorNavItems] :
    role === 'deputy' ? [...deputyNavItems] :
    role === 'educator' ? [...educatorNavItems] :
    role === 'registrar' ? [...registrarNavItems] :
    role === 'canteen' ? [...canteenNavItems] :
    role === 'smm' ? [...smmNavItems] :
    role === 'nurse' ? [...nurseNavItems] :
    role === 'psychologist' ? [...psychNavItems] :
    role === 'social_ped' ? [...socialNavItems] :
    role === 'tech' ? [...techNavItems] :
    role === 'janitor' ? [...janitorNavItems] :
    [...baseNavItems]

  if (role === 'teacher') {
    navItems.splice(1, 0, { href: '/brief', label: 'nav.brief', icon: ClipboardList })
    navItems.splice(2, 0, { href: '/curator', label: 'nav.curator', icon: NotebookPen })
  }
  // студенту и родителю — «Здоровье и помощь», преподавателю — кнопка вызова медсестры
  if (role === 'student' || role === 'parent') {
    const at = navItems.findIndex((i) => i.href === '/messages')
    navItems.splice(at < 0 ? navItems.length : at, 0, { href: '/health', label: 'nav.health', icon: HeartPulse })
  }
  if (role === 'teacher') navItems.splice(3, 0, { href: '/help', label: 'nav.help', icon: Siren })
  if (role === 'teacher') navItems.splice(4, 0, { href: '/tech/call', label: 'nav.tech_call', icon: Wrench })
  if (role === 'director' || role === 'deputy') navItems.push({ href: '/tech/summary', label: 'nav.tech_summary', icon: Wrench })
  // уборка: администрация видит заявки и закупки
  if (role === 'director' || role === 'deputy' || role === 'admin') navItems.push({ href: '/janitor', label: 'nav.janitor', icon: BrushCleaning })
  if (role === 'director' || role === 'deputy' || role === 'educator' || role === 'admin') {
    navItems.push({ href: '/health/summary', label: 'nav.health_summary', icon: Activity })
  }
  // «Безопасность»: тревога, отметки и памятки — у всех
  {
    const at = navItems.findIndex((i) => i.href === '/contacts')
    navItems.splice(at < 0 ? navItems.length : at, 0, { href: '/alert', label: 'nav.alert', icon: ShieldAlert })
  }
  if (role !== 'canteen') {
    const at = navItems.findIndex((i) => i.href === '/contacts')
    navItems.splice(at < 0 ? navItems.length : at, 0, { href: '/canteen', label: 'nav.canteen', icon: UtensilsCrossed })
  }
  if (role === 'admin') {
    navItems.push({ href: '/director', label: 'nav.director', icon: BarChart3 })
    navItems.push({ href: '/educator/activity', label: 'nav.edu_activity', icon: Trophy })
    navItems.push({ href: '/admin', label: 'nav.admin', icon: Settings })
    navItems.push({ href: '/guard/keys', label: 'nav.keys', icon: Key })
    navItems.push({ href: '/nurse/calls', label: 'nav.nurse_calls', icon: Siren })
    navItems.push({ href: '/tech', label: 'nav.tech', icon: Wrench })
  }

  // пункты меню — обычные ссылки (страница загружается заново), поэтому прокрутку длинного меню
  // запоминаем и восстанавливаем, иначе после каждого перехода список «уезжает» к началу
  const navRef = useRef<HTMLElement>(null)
  // пункт, на который только что нажали: вместо значка — крутилка, пока грузится новая страница
  const [pending, setPending] = useState<string | null>(null)
  useEffect(() => {
    // вернулись «назад», браузер достал страницу из памяти — крутилки быть не должно
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setPending(null)
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])
  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    try {
      const saved = Number(sessionStorage.getItem('nav-scroll'))
      if (saved > 0) nav.scrollTop = saved
    } catch {}
    // активный пункт всё равно должен быть виден (например, перешли по ссылке не из меню)
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]')
    if (active) {
      const top = active.offsetTop - nav.offsetTop
      if (top < nav.scrollTop || top + active.offsetHeight > nav.scrollTop + nav.clientHeight) {
        nav.scrollTop = Math.max(0, top - nav.clientHeight / 3)
      }
    }
  }, [])
  const saveScroll = () => {
    try {
      if (navRef.current) sessionStorage.setItem('nav-scroll', String(Math.round(navRef.current.scrollTop)))
    } catch {}
  }

  const activeHref = navItems
    .map((i) => i.href)
    .filter((h) => (h === '/dashboard' ? pathname === h : pathname === h || pathname.startsWith(h + '/')))
    .sort((x, y) => y.length - x.length)[0]

  return (
    <aside
      className="relative overflow-hidden w-64 shrink-0 h-full flex flex-col p-5 border-r"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <SidebarBackground />
      <div className="relative z-20 mb-8 px-1 flex items-center justify-between">
        <LogoButton />
        <NotificationBell />
      </div>

      <nav ref={navRef} onScroll={saveScroll} onClick={saveScroll} className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
        {navItems.map((item) => {
          // активен самый точный пункт: на /canteen/manage подсвечивается «Меню на сегодня», а не ещё и «Столовая»
          const isActive = item.href === activeHref
          const isPending = pending === item.href && !isActive

          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              aria-busy={isPending || undefined}
              onClick={(e) => {
                // нажали — сразу показываем, что пункт грузится (страница с сервера может открываться секунду-другую)
                if (!isActive && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) setPending(item.href)
              }}
              className="relative flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors duration-200"
              style={{
                color: isActive ? 'var(--color-primary)' : '#4B4A47',
                background: isActive ? 'var(--color-bg)' : 'transparent',
              }}
              onMouseEnter={(e) => {
                if (!isActive) e.currentTarget.style.background = 'var(--color-bg)'
              }}
              onMouseLeave={(e) => {
                if (!isActive) e.currentTarget.style.background = 'transparent'
              }}
            >
              {isActive && (
                <span
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full"
                  style={{ background: 'var(--color-primary)' }}
                />
              )}
              {isPending ? <span className="nav-spin animate-spin" aria-hidden /> : <item.icon size={18} strokeWidth={2} />}
              {t(item.label as I18nKey)}
            </a>
          )
        })}
      </nav>

      <div className="relative z-10 border-t pt-4 mt-4 space-y-3 shrink-0" style={{ borderColor: 'var(--color-border)' }}>
        <a href="/profile" className="flex items-center gap-2.5 px-1 hover:opacity-80 transition-opacity">
          <Avatar name={userName} role={role} size={32} avatarUrl={avatarUrl} />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{userName}</p>
            <p className="text-xs text-gray-500">{t(`role.${role}` as I18nKey)}</p>
          </div>
        </a>
        <FeedbackButton />
        {/* «нет бумаги / мыла, мусор» — любой может сообщить уборщику */}
        {role !== 'janitor' && (
          <a href="/janitor/report" className="flex items-center gap-2 px-1 text-sm text-gray-500 transition-colors hover:text-[var(--color-primary)]">
            <BrushCleaning size={16} />
            {t('nav.janitor_report')}
          </a>
        )}
        <form
          action="/api/auth/signout"
          method="post"
          onSubmit={(e) => {
            // сначала отвязываем push-уведомления этого браузера, потом выходим
            e.preventDefault()
            const form = e.currentTarget
            try { sessionStorage.clear() } catch {}
            void dropPushForThisDevice().finally(() => form.submit())
          }}
        >
          <button
            type="submit"
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-red-600 transition-colors px-1"
          >
            <LogOut size={16} />
            {t('nav.logout')}
          </button>
        </form>
      </div>
    </aside>
  )
}
