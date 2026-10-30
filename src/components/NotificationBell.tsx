'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { TFn } from '@/lib/i18n/dict'
import {
  Bell, BellOff, Check, ExternalLink, X, MessageSquare,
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

function kindOf(n: Notification): { Icon: typeof Bell; bg: string; fg: string; action: 'act.grades' | 'act.attendance' | 'act.task' | 'act.thesis' | 'act.library' | 'act.praise' | 'act.chat' } {
  const t = n.title.toLowerCase()
  if (t.includes('оценк') && !t.includes('защит')) {
    return { Icon: GraduationCap, bg: 'var(--tint-green)', fg: '#15803D', action: 'act.grades' }
  }
  if (t.includes('пропуск') || t.includes('опоздан')) {
    return { Icon: ClipboardCheck, bg: 'var(--tint-amber)', fg: '#B45309', action: 'act.attendance' }
  }
  if (t.includes('задани') || t.includes('работа')) {
    return { Icon: BookOpenCheck, bg: 'var(--tint-blue)', fg: '#1D4E89', action: 'act.task' }
  }
  if (t.includes('диплом') || t.includes('тема') || t.includes('защит')) {
    return { Icon: FileText, bg: 'var(--tint-red)', fg: 'var(--color-primary)', action: 'act.thesis' }
  }
  if (t.includes('книг') || t.includes('заявка на книгу')) {
    return { Icon: BookMarked, bg: 'var(--tint-blue)', fg: '#1D4E89', action: 'act.library' }
  }
  if (t.includes('похвал')) {
    return { Icon: Sparkles, bg: 'var(--tint-amber)', fg: '#B45309', action: 'act.praise' }
  }
  return { Icon: MessageSquare, bg: 'var(--tint-neutral)', fg: 'var(--color-ink)', action: 'act.chat' }
}

function timeAgo(iso: string, t: TFn): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return t('bell.just_now')
  const m = Math.floor(s / 60)
  if (m < 60) return t('bell.min_ago', { n: m })
  const h = Math.floor(m / 60)
  if (h < 24) return t('bell.h_ago', { n: h })
  return t('bell.d_ago', { n: Math.floor(h / 24) })
}

const TOAST_MS = 4500

const CSS = `
@keyframes toastSlideIn{0%{opacity:0;transform:translateX(120%) scale(.9)}100%{opacity:1;transform:translateX(0) scale(1)}}
@keyframes panelIn{0%{opacity:0;transform:translate3d(-8px,6px,0) scale(.96)}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}
@keyframes itemIn{0%{opacity:0;transform:translate3d(0,10px,0)}100%{opacity:1;transform:translate3d(0,0,0)}}
@keyframes overlayIn{0%{opacity:0}100%{opacity:1}}
@keyframes bellRing{0%,100%{transform:rotate(0)}15%{transform:rotate(16deg)}30%{transform:rotate(-14deg)}45%{transform:rotate(10deg)}60%{transform:rotate(-8deg)}75%{transform:rotate(4deg)}}
@keyframes badgePop{0%{transform:scale(.4)}60%{transform:scale(1.25)}100%{transform:scale(1)}}
@keyframes dotPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(1.5)}}
@keyframes toastBar{0%{transform:scaleX(1)}100%{transform:scaleX(0)}}
.animate-notif-toast{animation:toastSlideIn .4s cubic-bezier(.16,1,.3,1) forwards}
.notif-panel{animation:panelIn .28s cubic-bezier(.16,1,.3,1) both;transform-origin:left top}
.notif-overlay{animation:overlayIn .2s ease both}
.notif-item{animation:itemIn .35s cubic-bezier(.16,1,.3,1) both}
.bell-ring{animation:bellRing .9s ease-in-out;transform-origin:50% 10%}
.badge-pop{animation:badgePop .4s cubic-bezier(.16,1,.3,1)}
.notif-dot{animation:dotPulse 1.8s ease-in-out infinite}
.toast-bar{transform-origin:left;animation:toastBar ${TOAST_MS}ms linear forwards}
@media (prefers-reduced-motion:reduce){
.animate-notif-toast,.notif-panel,.notif-overlay,.notif-item,.bell-ring,.badge-pop,.notif-dot,.toast-bar{animation:none!important}
}
`

type Pos = { mobile: boolean; left: number; top: number }

export default function NotificationBell({ userId }: { userId?: string }) {
  const { t } = useI18n()
  const supabase = createClient()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [activeUserId, setActiveUserId] = useState<string | null>(userId || null)
  const [activeToasts, setActiveToasts] = useState<Notification[]>([])
  const [mounted, setMounted] = useState(false)
  const [ringing, setRinging] = useState(false)
  const [pos, setPos] = useState<Pos>({ mobile: true, left: 16, top: 80 })
  const btnRef = useRef<HTMLButtonElement>(null)

  const unreadCount = notifications.filter((n) => !n.is_read).length

  useEffect(() => {
    setMounted(true)
  }, [])

  const playNotificationSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(523.25, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.1)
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
      if (user) setActiveUserId(user.id)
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

    // напоминания «скоро начнётся» создаются при открытии портала и раз в 5 минут
    const remind = () => { void supabase.rpc('event_reminders') }
    remind()
    fetchNotifications()
    const reminderTimer = setInterval(remind, 5 * 60 * 1000)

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

          setRinging(false)
          requestAnimationFrame(() => setRinging(true))
          setTimeout(() => setRinging(false), 1000)

          setTimeout(() => {
            setActiveToasts((prev) => prev.filter((t) => t.id !== newNotif.id))
          }, TOAST_MS)
        }
      )
      .subscribe()

    return () => {
      clearInterval(reminderTimer)
      supabase.removeChannel(channel)
    }
  }, [activeUserId, supabase])

  async function markAsRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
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

  const toggle = () => {
    if (!isOpen && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      const mobile = window.innerWidth < 640
      setPos({
        mobile,
        left: Math.max(12, Math.min(r.right + 16, window.innerWidth - 400)),
        top: Math.max(12, mobile ? r.bottom + 12 : r.top),
      })
    }
    setIsOpen((v) => !v)
  }

  const panelStyle = pos.mobile
    ? { left: 16, right: 16, top: pos.top }
    : { left: pos.left, top: pos.top, width: 384 }

  return (
    <>
      <div className="relative">
        <button
          ref={btnRef}
          onClick={toggle}
          className="relative p-2 rounded-lg transition-colors focus:outline-none"
          style={{ color: 'var(--color-ink)' }}
          aria-label={t('bell.title')}
        >
          <span className={`block ${ringing ? 'bell-ring' : ''}`}>
            <Bell size={20} />
          </span>
          {unreadCount > 0 && (
            <span
              key={unreadCount}
              className="badge-pop absolute top-1 right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full text-[10px] font-bold text-white"
              style={{ background: 'var(--color-primary)', boxShadow: '0 0 0 2px var(--color-surface)' }}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {mounted && createPortal(
        <>
          <style>{CSS}</style>

          {isOpen && (
            <>
              <div
                className="notif-overlay fixed inset-0 z-[9990]"
                style={{ background: 'rgba(0,0,0,0.25)' }}
                onClick={() => setIsOpen(false)}
              />
              <div
                className="notif-panel fixed z-[9991] rounded-2xl border overflow-hidden"
                style={{
                  ...panelStyle,
                  background: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  boxShadow: '0 24px 48px -12px rgba(0,0,0,0.45), 0 8px 16px -8px rgba(0,0,0,0.3)',
                }}
              >
                <div
                  className="h-[3px]"
                  style={{ background: 'linear-gradient(90deg, var(--color-primary), #ff6b7a, var(--color-primary))' }}
                />

                <div className="flex items-center justify-between px-4 pt-4 pb-3">
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-semibold text-[15px]" style={{ color: 'var(--color-ink)' }}>
                      {t('bell.title')}
                    </h3>
                    {unreadCount > 0 && (
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                        style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
                      >
                        {t('bell.new', { n: unreadCount })}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-[var(--color-ink)] transition-colors"
                    aria-label={t('common.close')}
                  >
                    <X size={16} />
                  </button>
                </div>

                {unreadCount > 0 && (
                  <div className="px-4 pb-3">
                    <button
                      onClick={markAllAsRead}
                      className="text-xs font-medium flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-opacity hover:opacity-80"
                      style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
                    >
                      <Check size={12} /> {t('bell.read_all')}
                    </button>
                  </div>
                )}

                <div
                  className="overflow-y-auto space-y-2 px-3 pb-3"
                  style={{ maxHeight: 'min(60vh, 26rem)' }}
                >
                  {notifications.map((n, i) => {
                    const { Icon, bg, fg } = kindOf(n)
                    const unread = !n.is_read
                    return (
                      <div
                        key={n.id}
                        className="notif-item relative flex gap-3 p-3 rounded-xl overflow-hidden"
                        style={{
                          animationDelay: `${i * 45}ms`,
                          background: unread ? 'var(--tint-red)' : 'var(--color-bg)',
                          border: `1px solid ${unread ? 'var(--color-border)' : 'transparent'}`,
                        }}
                      >
                        {unread && (
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[3px]"
                            style={{ background: 'var(--color-primary)' }}
                          />
                        )}
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                          style={{ background: bg, color: fg }}
                        >
                          <Icon size={17} />
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="truncate text-[13px] font-semibold"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              {n.title}
                            </span>
                            {unread && (
                              <span
                                className="notif-dot h-2 w-2 shrink-0 rounded-full"
                                style={{ background: 'var(--color-primary)' }}
                              />
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-gray-500 line-clamp-3">{n.message}</p>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-[10px] text-gray-400">{timeAgo(n.created_at, t)}</span>
                            <div className="flex items-center gap-3">
                              {unread && (
                                <button
                                  onClick={() => markAsRead(n.id)}
                                  className="text-[11px] text-gray-400 hover:text-[var(--color-ink)] flex items-center gap-1"
                                  title={t('bell.mark_read')}
                                >
                                  <Check size={11} /> {t('bell.read')}
                                </button>
                              )}
                              {n.link && (
                                <a
                                  href={n.link}
                                  onClick={() => {
                                    markAsRead(n.id)
                                    setIsOpen(false)
                                  }}
                                  className="flex items-center gap-1 text-[11px] font-semibold hover:underline"
                                  style={{ color: 'var(--color-primary)' }}
                                >
                                  {t('bell.go')} <ExternalLink size={10} />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}

                  {notifications.length === 0 && (
                    <div className="flex flex-col items-center gap-2 py-10 text-gray-500">
                      <div
                        className="flex h-12 w-12 items-center justify-center rounded-2xl"
                        style={{ background: 'var(--color-bg)' }}
                      >
                        <BellOff size={22} />
                      </div>
                      <p className="text-sm font-medium">{t('bell.empty')}</p>
                      <p className="text-xs text-gray-400">{t('bell.empty_sub')}</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          <div
            className="fixed right-3 sm:right-5 left-3 sm:left-auto z-[9999] flex flex-col gap-3 sm:max-w-sm sm:w-full pointer-events-none"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
            {activeToasts.map((toast) => {
              const { Icon, bg, fg, action } = kindOf(toast)
              return (
                <div
                  key={toast.id}
                  className="animate-notif-toast pointer-events-auto p-4 rounded-2xl border flex items-start gap-3 relative overflow-hidden"
                  style={{
                    background: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                    boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25), 0 8px 10px -6px rgba(0,0,0,0.2)',
                  }}
                >
                  <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: 'var(--color-primary)' }} />

                  <div className="p-2 rounded-xl shrink-0 mt-0.5" style={{ background: bg, color: fg }}>
                    <Icon size={18} />
                  </div>

                  <div className="flex-1 min-w-0 pr-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold truncate" style={{ color: 'var(--color-ink)' }}>
                        {toast.title}
                      </h4>
                      <span className="text-[10px] text-gray-400 shrink-0">{t('bell.now')}</span>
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
                        {t(action)} <ExternalLink size={10} />
                      </a>
                    )}
                  </div>

                  <button
                    onClick={() => removeToast(toast.id)}
                    className="p-1 rounded-lg shrink-0 text-gray-400 hover:text-[var(--color-ink)]"
                    aria-label={t('common.close')}
                  >
                    <X size={14} />
                  </button>

                  <div
                    className="toast-bar absolute left-0 right-0 bottom-0 h-[3px]"
                    style={{ background: 'var(--color-primary)', opacity: 0.55 }}
                  />
                </div>
              )
            })}
          </div>
        </>,
        document.body
      )}
    </>
  )
}
