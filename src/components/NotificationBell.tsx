'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/lib/supabase/client'
import {
  Bell, Check, ExternalLink, X, MessageSquare,
  GraduationCap, ClipboardCheck, BookOpenCheck, FileText, BookMarked, Sparkles,
} from 'lucide-react'

type Notification = {
  id: string
  title: string
  message: string
  link: string
  is_read: boolean
  created_at: string
}

function kindOf(n: Notification): { Icon: typeof Bell; bg: string; fg: string; action: string } {
  const t = n.title.toLowerCase()
  if (t.includes('оценк') && !t.includes('защит')) {
    return { Icon: GraduationCap, bg: 'var(--tint-green)', fg: '#15803D', action: 'Открыть оценки' }
  }
  if (t.includes('пропуск') || t.includes('опоздан')) {
    return { Icon: ClipboardCheck, bg: 'var(--tint-amber)', fg: '#B45309', action: 'Открыть посещаемость' }
  }
  if (t.includes('задани') || t.includes('работа')) {
    return { Icon: BookOpenCheck, bg: 'var(--tint-blue)', fg: '#1D4E89', action: 'Открыть задание' }
  }
  if (t.includes('диплом') || t.includes('тема') || t.includes('защит')) {
    return { Icon: FileText, bg: 'var(--tint-red)', fg: 'var(--color-primary)', action: 'Открыть дипломную' }
  }
  if (t.includes('книг') || t.includes('заявка на книгу')) {
    return { Icon: BookMarked, bg: 'var(--tint-blue)', fg: '#1D4E89', action: 'Открыть библиотеку' }
  }
  if (t.includes('похвал')) {
    return { Icon: Sparkles, bg: 'var(--tint-amber)', fg: '#B45309', action: 'Открыть похвалы' }
  }
  return { Icon: MessageSquare, bg: 'var(--tint-neutral)', fg: 'var(--color-ink)', action: 'Открыть чат' }
}

export default function NotificationBell({ userId }: { userId?: string }) {
  const supabase = createClient()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [activeUserId, setActiveUserId] = useState<string | null>(userId || null)
  const [activeToasts, setActiveToasts] = useState<Notification[]>([])
  const [mounted, setMounted] = useState(false)

  const unreadCount = notifications.filter((n) => !n.is_read).length

  useEffect(() => {
    setMounted(true)
  }, [])

  // Чистый звуковой сигнал Web Audio API
  const playNotificationSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()

      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(523.25, ctx.currentTime) // C5
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.1) // E5

      gain.gain.setValueAtTime(0.12, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start()
      osc.stop(ctx.currentTime + 0.3)
    } catch {
      // Игнорируем автоблокировку звука
    }
  }

  useEffect(() => {
    async function resolveUser() {
      if (userId) {
        setActiveUserId(userId)
        return
      }
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        setActiveUserId(user.id)
      }
    }
    resolveUser()
  }, [userId, supabase])

  useEffect(() => {
    if (!activeUserId) return

    async function fetchNotifications() {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', activeUserId)
        .order('created_at', { ascending: false })
        .limit(10)

      if (data) setNotifications(data)
    }

    fetchNotifications()

    const channel = supabase
      .channel(`user-notifications-${activeUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${activeUserId}`,
        },
        (payload) => {
          const newNotif = payload.new as Notification

          setNotifications((prev) => [newNotif, ...prev.slice(0, 9)])
          setActiveToasts((prev) => [...prev, newNotif])
          playNotificationSound()

          // Авто-скрытие через 4.5 секунды
          setTimeout(() => {
            setActiveToasts((prev) => prev.filter((t) => t.id !== newNotif.id))
          }, 4500)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeUserId, supabase])

  async function markAsRead(id: string) {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    )
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  }

  async function markAllAsRead() {
    if (!activeUserId) return
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', activeUserId)
      .eq('is_read', false)
  }

  const removeToast = (id: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== id))
  }

  return (
    <>
      <div className="relative z-50">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="relative p-2 rounded-lg transition-colors focus:outline-none"
          style={{ color: 'var(--color-ink)' }}
          aria-label="Уведомления"
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span
              className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-white"
              style={{ background: 'var(--color-primary)' }}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {isOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <div
              className="fixed inset-x-4 top-16 sm:absolute sm:left-full sm:top-0 sm:ml-4 sm:inset-x-auto w-auto sm:w-80 md:w-96 rounded-xl border p-4 shadow-2xl z-50"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            >
              <div
                className="flex items-center justify-between pb-3 mb-3 border-b"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm" style={{ color: 'var(--color-ink)' }}>
                    Уведомления
                  </h3>
                  {unreadCount > 0 && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                      style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs flex items-center gap-1 hover:underline"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      <Check size={12} /> Прочитать все
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpen(false)}
                    className="p-1 rounded text-gray-400 hover:text-[var(--color-ink)]"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {notifications.map((n) => {
                  const { Icon, bg, fg } = kindOf(n)
                  return (
                    <div
                      key={n.id}
                      className="p-3 rounded-lg text-xs flex gap-2.5 transition-colors"
                      style={
                        !n.is_read
                          ? { background: 'var(--tint-red)', border: '1px solid var(--color-border)' }
                          : { background: 'var(--color-bg)', border: '1px solid transparent' }
                      }
                    >
                      <div
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                        style={{ background: bg, color: fg }}
                      >
                        <Icon size={14} />
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2 font-medium" style={{ color: 'var(--color-ink)' }}>
                          <span className="truncate">{n.title}</span>
                          {!n.is_read && (
                            <button
                              onClick={() => markAsRead(n.id)}
                              className="shrink-0 text-gray-400 hover:text-[var(--color-ink)]"
                              title="Отметить как прочитанное"
                            >
                              <Check size={14} />
                            </button>
                          )}
                        </div>
                        <p className="leading-relaxed text-gray-500">{n.message}</p>
                        {n.link && (
                          <a
                            href={n.link}
                            onClick={() => {
                              markAsRead(n.id)
                              setIsOpen(false)
                            }}
                            className="mt-0.5 flex items-center gap-1 font-medium hover:underline"
                            style={{ color: 'var(--color-primary)' }}
                          >
                            Перейти <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}

                {notifications.length === 0 && (
                  <p className="text-center py-6 text-gray-500">Нет новых уведомлений</p>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Всплывающие плашки в правом верхнем углу (вынесены через Portal) */}
      {mounted && createPortal(
        <div className="fixed top-5 right-5 z-[9999] flex flex-col gap-3 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          <style>{`
            @keyframes toastSlideIn {
              0% { opacity: 0; transform: translateX(120%) scale(0.9); }
              100% { opacity: 1; transform: translateX(0) scale(1); }
            }
            .animate-notif-toast {
              animation: toastSlideIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            }
          `}</style>
          {activeToasts.map((toast) => {
            const { Icon, bg, fg, action } = kindOf(toast)
            return (
              <div
                key={toast.id}
                className="animate-notif-toast pointer-events-auto p-4 rounded-2xl border shadow-2xl flex items-start gap-3 relative overflow-hidden"
                style={{
                  background: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25), 0 8px 10px -6px rgba(0,0,0,0.2)',
                }}
              >
                <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: 'var(--color-primary)' }} />

                <div
                  className="p-2 rounded-xl shrink-0 mt-0.5"
                  style={{ background: bg, color: fg }}
                >
                  <Icon size={18} />
                </div>

                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold truncate" style={{ color: 'var(--color-ink)' }}>
                      {toast.title}
                    </h4>
                    <span className="text-[10px] text-gray-400 shrink-0">сейчас</span>
                  </div>
                  <p className="text-xs mt-1 line-clamp-2 leading-relaxed text-gray-500">{toast.message}</p>
                  {toast.link && (
                    <a
                      href={toast.link}
                      onClick={() => {
                        markAsRead(toast.id)
                        removeToast(toast.id)
                      }}
                      className="mt-2 text-[11px] inline-flex items-center gap-1 font-semibold hover:underline"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      {action} <ExternalLink size={10} />
                    </a>
                  )}
                </div>

                <button
                  onClick={() => removeToast(toast.id)}
                  className="p-1 rounded-lg shrink-0 text-gray-400 hover:text-[var(--color-ink)]"
                >
                  <X size={14} />
                </button>
              </div>
            )
          })}
        </div>,
        document.body
      )}
    </>
  )
}
