'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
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

      {/* Всплывающие плашки WhatsApp-style в правом верхнем углу (вынесены через Portal) */}
      {mounted && createPortal(
        <div className="fixed top-5 right-5 z-[9999] flex flex-col gap-3 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          <style>{`
            @keyframes whatsappSlideIn {
              0% {
                opacity: 0;
                transform: translateX(120%) scale(0.9);
              }
              100% {
                opacity: 1;
                transform: translateX(0) scale(1);
              }
            }
            .animate-whatsapp-toast {
              animation: whatsappSlideIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            }
          `}</style>
          {activeToasts.map((toast) => (
            <div
              key={toast.id}
              className="animate-whatsapp-toast pointer-events-auto p-4 rounded-2xl border shadow-2xl flex items-start gap-3 relative overflow-hidden"
              style={{
                background: 'rgba(24, 24, 27, 0.92)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderColor: 'rgba(255, 255, 255, 0.12)',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)'
              }}
            >
              {/* Красная вертикальная полоска акцента */}
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-red-600 rounded-l-full" />

              <div className="p-2 rounded-xl bg-red-500/15 text-red-500 shrink-0 mt-0.5 border border-red-500/20">
                <MessageSquare size={18} />
              </div>

              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-white truncate">{toast.title}</h4>
                  <span className="text-[10px] text-gray-400 shrink-0">сейчас</span>
                </div>
                <p className="text-xs text-gray-300 mt-1 line-clamp-2 leading-relaxed font-normal">
                  {toast.message}
                </p>
                {toast.link && (
                  <a
                    href={toast.link}
                    onClick={() => {
                      markAsRead(toast.id)
                      removeToast(toast.id)
                    }}
                    className="mt-2 text-[11px] text-red-400 hover:text-red-300 transition-colors inline-flex items-center gap-1 font-semibold"
                  >
                    Открыть чат <ExternalLink size={10} />
                  </a>
                )}
              </div>

              <button
                onClick={() => removeToast(toast.id)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}
