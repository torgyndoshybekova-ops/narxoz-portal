'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Bell, Check, ExternalLink, X, MessageSquare } from 'lucide-react'

type Notification = {
  id: string
  title: string
  message: string
  link: string
  is_read: boolean
  created_at: string
}

export default function NotificationBell({ userId }: { userId?: string }) {
  const supabase = createClient()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [activeUserId, setActiveUserId] = useState<string | null>(userId || null)
  const [activeToasts, setActiveToasts] = useState<Notification[]>([])

  const unreadCount = notifications.filter((n) => !n.is_read).length

  // Воспроизведение звука с помощью Web Audio API (работает мгновенно)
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
      
      gain.gain.setValueAtTime(0.15, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start()
      osc.stop(ctx.currentTime + 0.35)
    } catch {
      // Игнорируем блокировку браузером при отсутствии активности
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
          
          // 1. Добавляем в общий список в колокольчике
          setNotifications((prev) => [newNotif, ...prev.slice(0, 9)])
          
          // 2. Добавляем во всплывающие тосты
          setActiveToasts((prev) => [...prev, newNotif])

          // 3. Воспроизводим звук
          playNotificationSound()

          // Автоматически скрываем плашку через 5 секунд
          setTimeout(() => {
            setActiveToasts((prev) => prev.filter((t) => t.id !== newNotif.id))
          }, 5000)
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
          className="relative p-2 text-gray-400 hover:text-gray-200 transition-colors focus:outline-none rounded-lg hover:bg-white/5"
          aria-label="Уведомления"
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {isOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsOpen(false)}
            />
            <div
              className="fixed inset-x-4 top-16 sm:absolute sm:left-full sm:top-0 sm:ml-4 sm:inset-x-auto w-auto sm:w-80 md:w-96 rounded-xl border p-4 shadow-2xl z-50"
              style={{
                background: 'var(--color-surface, #18181b)',
                borderColor: 'var(--color-border, #27272a)',
              }}
            >
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-gray-800">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm text-gray-200">Уведомления</h3>
                  {unreadCount > 0 && (
                    <span className="text-[10px] bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded-full font-medium">
                      {unreadCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs text-red-500 hover:underline flex items-center gap-1"
                    >
                      <Check size={12} /> Прочитать все
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpen(false)}
                    className="text-gray-400 hover:text-white p-1 rounded"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded-lg text-xs flex flex-col gap-1 transition-colors ${
                      !n.is_read ? 'bg-red-500/10 border border-red-500/20' : 'bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between font-medium text-gray-200">
                      <span>{n.title}</span>
                      {!n.is_read && (
                        <button
                          onClick={() => markAsRead(n.id)}
                          className="text-gray-400 hover:text-white"
                          title="Отметить как прочитанное"
                        >
                          <Check size={14} />
                        </button>
                      )}
                    </div>
                    <p className="text-gray-400 leading-relaxed">{n.message}</p>
                    {n.link && (
                      <a
                        href={n.link}
                        onClick={() => {
                          markAsRead(n.id)
                          setIsOpen(false)
                        }}
                        className="mt-1 text-red-400 hover:underline flex items-center gap-1 font-medium"
                      >
                        Перейти <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                ))}

                {notifications.length === 0 && (
                  <p className="text-gray-500 text-center py-6">
                    Нет новых уведомлений
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Всплывающие плашки (Toasts) в правом нижнем углу */}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-3 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {activeToasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto p-4 rounded-xl border shadow-2xl transition-all animate-in slide-in-from-bottom-5 duration-300 flex items-start gap-3"
            style={{
              background: 'var(--color-surface, #18181b)',
              borderColor: 'var(--color-primary, #dc2626)',
            }}
          >
            <div className="p-2 rounded-lg bg-red-500/10 text-red-500 shrink-0">
              <MessageSquare size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-semibold text-gray-200 truncate">{toast.title}</h4>
              <p className="text-xs text-gray-400 mt-0.5 line-clamp-2 leading-relaxed">{toast.message}</p>
              {toast.link && (
                <a
                  href={toast.link}
                  onClick={() => {
                    markAsRead(toast.id)
                    removeToast(toast.id)
                  }}
                  className="mt-2 text-xs text-red-400 hover:underline inline-flex items-center gap-1 font-medium"
                >
                  Открыть <ExternalLink size={10} />
                </a>
              )}
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-gray-500 hover:text-gray-300 p-1 rounded"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
