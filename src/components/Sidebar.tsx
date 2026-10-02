'use client'

import { usePathname } from 'next/navigation'
import Logo from './Logo'
import Avatar from './Avatar'
import NotificationBell from './NotificationBell'
import SidebarBackground from './SidebarBackground'
import { LayoutDashboard, GraduationCap, Users, MessageSquare, Settings, LogOut, CalendarDays, Key, ClipboardList, ClipboardCheck, BookOpenCheck, Award, FileText, History as HistoryIcon, Sparkles, BookMarked } from 'lucide-react'

type Role = 'admin' | 'teacher' | 'student' | 'parent' | 'guard' | 'library'

const roleLabel: Record<Role, string> = {
  admin: 'Администратор',
  teacher: 'Преподаватель',
  student: 'Студент',
  parent: 'Родитель',
  guard: 'Охранник',
  library: 'Библиотекарь',
}

const baseNavItems = [
  { href: '/dashboard', label: 'Главная', icon: LayoutDashboard },
  { href: '/schedule', label: 'Расписание', icon: CalendarDays },
  { href: '/grades', label: 'Оценки', icon: GraduationCap },
  { href: '/attendance', label: 'Посещаемость', icon: ClipboardCheck },
  { href: '/homework', label: 'Домашние задания', icon: BookOpenCheck },
  { href: '/grades/finals', label: 'Итоги', icon: Award },
  { href: '/grades/history', label: 'История оценок', icon: HistoryIcon },
  { href: '/praises', label: 'Похвалы', icon: Sparkles },
  { href: '/thesis', label: 'Дипломные', icon: FileText },
  { href: '/library', label: 'Библиотека', icon: BookMarked },
  { href: '/contacts', label: 'Контакты', icon: Users },
  { href: '/messages', label: 'Сообщения', icon: MessageSquare },
]

const parentNavItems = [
  { href: '/dashboard', label: 'Главная', icon: LayoutDashboard },
  { href: '/schedule', label: 'Расписание', icon: CalendarDays },
  { href: '/grades', label: 'Оценки', icon: GraduationCap },
  { href: '/attendance', label: 'Посещаемость', icon: ClipboardCheck },
  { href: '/homework', label: 'Домашние задания', icon: BookOpenCheck },
  { href: '/grades/finals', label: 'Итоги', icon: Award },
  { href: '/grades/history', label: 'История оценок', icon: HistoryIcon },
  { href: '/praises', label: 'Похвалы', icon: Sparkles },
  { href: '/thesis', label: 'Дипломные', icon: FileText },
  { href: '/library', label: 'Библиотека', icon: BookMarked },
  { href: '/messages', label: 'Сообщения', icon: MessageSquare },
]

const guardNavItems = [
  { href: '/dashboard', label: 'Главная', icon: LayoutDashboard },
  { href: '/guard/keys', label: 'Ключи', icon: Key },
  { href: '/guard/shift', label: 'Смена', icon: ClipboardList },
  { href: '/messages', label: 'Сообщения', icon: MessageSquare },
]

const libraryNavItems = [
  { href: '/dashboard', label: 'Главная', icon: LayoutDashboard },
  { href: '/library', label: 'Библиотека', icon: BookMarked },
  { href: '/messages', label: 'Сообщения', icon: MessageSquare },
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

  const navItems =
    role === 'parent' ? [...parentNavItems] :
    role === 'guard' ? [...guardNavItems] :
    role === 'library' ? [...libraryNavItems] :
    [...baseNavItems]

  if (role === 'teacher') {
    navItems.splice(1, 0, { href: '/brief', label: 'Брифинг', icon: ClipboardList })
  }
  if (role === 'admin') {
    navItems.push({ href: '/admin', label: 'Админ-панель', icon: Settings })
    navItems.push({ href: '/guard/keys', label: 'Ключи', icon: Key })
  }

  return (
    <aside
      className="relative overflow-hidden w-64 shrink-0 h-full flex flex-col p-5 border-r"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <SidebarBackground />
      <div className="relative z-20 mb-8 px-1 flex items-center justify-between">
        <Logo />
        <NotificationBell />
      </div>

      <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
        {navItems.map((item) => {
          const isActive =
            item.href === '/dashboard' ? pathname === item.href : pathname.startsWith(item.href)

          return (
            <a
              key={item.href}
              href={item.href}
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
              <item.icon size={18} strokeWidth={2} />
              {item.label}
            </a>
          )
        })}
      </nav>

      <div className="relative z-10 border-t pt-4 mt-4 space-y-3 shrink-0" style={{ borderColor: 'var(--color-border)' }}>
        <a href="/profile" className="flex items-center gap-2.5 px-1 hover:opacity-80 transition-opacity">
          <Avatar name={userName} role={role} size={32} avatarUrl={avatarUrl} />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{userName}</p>
            <p className="text-xs text-gray-500">{roleLabel[role]}</p>
          </div>
        </a>
        <form action="/api/auth/signout" method="post">
          <button
            type="submit"
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-red-600 transition-colors px-1"
          >
            <LogOut size={16} />
            Выйти
          </button>
        </form>
      </div>
    </aside>
  )
}
