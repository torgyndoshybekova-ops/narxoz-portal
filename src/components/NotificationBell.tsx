'use client'

import { useIsClient } from '@/lib/useIsClient'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'

// Переходим только по внутренним ссылкам портала: «javascript:», «//чужой-сайт» и т. п. игнорируем
function openLink(link: string | null | undefined) {
  const l = (link || '').trim()
  if (l.startsWith('/') && !l.startsWith('//') && !l.includes('\\')) window.location.assign(l)
}
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { TFn } from '@/lib/i18n/dict'
import {
  Bell, BellOff, Check, X, MessageSquare,
  GraduationCap, ClipboardCheck, BookOpenCheck, FileText, BookMarked, Sparkles,
} from 'lucide-react'
import { messagePreview } from '@/lib/events'
// тексты уведомлений пишет база по-русски — переводим заголовки и шаблоны на язык портала
import { trNotifTitle, trNotifMessage } from '@/lib/i18n/notifText.mjs'

type Notification = {
  id: string
  title: string
  message: string
  link: string
  is_read: boolean
  created_at: string
}

function kindOf(n: Notification): { Icon: typeof Bell; bg: string; fg: string; grad: string; action: 'act.grades' | 'act.attendance' | 'act.task' | 'act.thesis' | 'act.library' | 'act.praise' | 'act.chat' } {
  const t = n.title.toLowerCase()
  if (t.includes('оценк') && !t.includes('защит')) {
    return { Icon: GraduationCap, bg: 'var(--tint-green)', fg: '#15803D', grad: 'linear-gradient(135deg,#34d399,#059669)', action: 'act.grades' }
  }
  if (t.includes('пропуск') || t.includes('опоздан')) {
    return { Icon: ClipboardCheck, bg: 'var(--tint-amber)', fg: '#B45309', grad: 'linear-gradient(135deg,#fbbf24,#d97706)', action: 'act.attendance' }
  }
  if (t.includes('задани') || t.includes('работа')) {
    return { Icon: BookOpenCheck, bg: 'var(--tint-blue)', fg: '#1D4E89', grad: 'linear-gradient(135deg,#60a5fa,#2563eb)', action: 'act.task' }
  }
  if (t.includes('диплом') || t.includes('тема') || t.includes('защит')) {
    return { Icon: FileText, bg: 'var(--tint-red)', fg: 'var(--color-primary)', grad: 'linear-gradient(135deg,#fb7185,#e11d48)', action: 'act.thesis' }
  }
  if (t.includes('книг') || t.includes('заявка на книгу')) {
    return { Icon: BookMarked, bg: 'var(--tint-blue)', fg: '#1D4E89', grad: 'linear-gradient(135deg,#a78bfa,#6d28d9)', action: 'act.library' }
  }
  if (t.includes('похвал')) {
    return { Icon: Sparkles, bg: 'var(--tint-amber)', fg: '#B45309', grad: 'linear-gradient(135deg,#fcd34d,#f59e0b)', action: 'act.praise' }
  }
  return { Icon: MessageSquare, bg: 'var(--tint-neutral)', fg: 'var(--color-ink)', grad: 'linear-gradient(135deg,#94a3b8,#475569)', action: 'act.chat' }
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
@keyframes toastSlideIn{0%{opacity:0;transform:translate3d(0,-18px,0) scale(.96)}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}
@keyframes panelIn{0%{opacity:0;transform:translate3d(-8px,6px,0) scale(.97)}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}
@keyframes itemIn{0%{opacity:0;transform:translate3d(0,8px,0)}100%{opacity:1;transform:translate3d(0,0,0)}}
@keyframes overlayIn{0%{opacity:0}100%{opacity:1}}
@keyframes bellRing{0%,100%{transform:rotate(0)}15%{transform:rotate(16deg)}30%{transform:rotate(-14deg)}45%{transform:rotate(10deg)}60%{transform:rotate(-8deg)}75%{transform:rotate(4deg)}}
@keyframes badgePop{0%{transform:scale(.4)}60%{transform:scale(1.25)}100%{transform:scale(1)}}
@keyframes toastBar{0%{transform:scaleX(1)}100%{transform:scaleX(0)}}
.animate-notif-toast{animation:toastSlideIn .38s cubic-bezier(.16,1,.3,1) forwards}
.notif-panel{animation:panelIn .26s cubic-bezier(.16,1,.3,1) both;transform-origin:left top}
.notif-overlay{animation:overlayIn .2s ease both}
.notif-item{animation:itemIn .3s cubic-bezier(.16,1,.3,1) both}
.notif-row{transition:background .15s ease}
.notif-row:hover{background:var(--color-bg)}
.notif-row:active{background:var(--tint-neutral)}
.bell-ring{animation:bellRing .9s ease-in-out;transform-origin:50% 10%}
.badge-pop{animation:badgePop .4s cubic-bezier(.16,1,.3,1)}
.toast-bar{transform-origin:left;animation:toastBar ${TOAST_MS}ms linear forwards}
.notif-scroll{scrollbar-width:thin}
@media (prefers-reduced-motion:reduce){
.animate-notif-toast,.notif-panel,.notif-overlay,.notif-item,.bell-ring,.badge-pop,.toast-bar{animation:none!important}
}
`

type Pos = { mobile: boolean; left: number; top: number }

export default function NotificationBell({ userId }: { userId?: string }) {
  const { t, lang } = useI18n()
  const pathname = usePathname()
  const pathRef = useRef(pathname)
  const supabase = createClient()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [activeUserId, setActiveUserId] = useState<string | null>(userId || null)
  const [activeToasts, setActiveToasts] = useState<Notification[]>([])
  const mounted = useIsClient()
  const [ringing, setRinging] = useState(false)
  const [pos, setPos] = useState<Pos>({ mobile: true, left: 16, top: 80 })
  const btnRef = useRef<HTMLButtonElement>(null)

  const unreadCount = notifications.filter((n) => !n.is_read).length

  // Открыт чат, в который приходит сообщение, — уведомление о нём не нужно: сразу считаем прочитанным
  useEffect(() => {
    pathRef.current = pathname
    if (!activeUserId || !pathname.startsWith('/messages/')) return
    // отмечаем в следующем кадре — без синхронного setState в эффекте
    const id = requestAnimationFrame(() => setNotifications((prev) => prev.map((n) => (n.link === pathname ? { ...n, is_read: true } : n))))
    void supabase.from('notifications').update({ is_read: true }).eq('user_id', activeUserId).eq('link', pathname).eq('is_read', false)
    return () => cancelAnimationFrame(id)
  }, [pathname, activeUserId, supabase])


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

          // Пользователь уже в этом чате (вкладка активна) — без всплывашки, звука и бейджа
          if (newNotif.link && newNotif.link === pathRef.current && !document.hidden) {
            setNotifications((prev) => [{ ...newNotif, is_read: true }, ...prev.slice(0, 9)])
            void supabase.from('notifications').update({ is_read: true }).eq('id', newNotif.id)
            return
          }

          setNotifications((prev) => [newNotif, ...prev.slice(0, 9)])
          setActiveToasts((prev) => [...prev, newNotif])
          // робот-талисман (если он на странице) тоже реагирует: радуется оценке, машет готовому заказу
          const act = kindOf(newNotif).action
          const roboKind = newNotif.title.startsWith('Заказ готов') ? 'canteen' : act === 'act.grades' ? 'grade_new' : act === 'act.praise' ? 'praise' : act === 'act.task' ? 'task' : null
          if (roboKind) window.dispatchEvent(new CustomEvent('robo-react', { detail: { kind: roboKind, href: newNotif.link || undefined } }))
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
                style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }}
                onClick={() => setIsOpen(false)}
              />
              <div
                className="notif-panel fixed z-[9991] overflow-hidden"
                style={{
                  ...panelStyle,
                  background: 'var(--color-surface)',
                  borderRadius: 18,
                  boxShadow: '0 30px 60px -15px rgba(0,0,0,0.45), 0 0 0 1px var(--color-border)',
                }}
              >
                <div className="flex items-center justify-between px-5 pt-4 pb-2">
                  <h3 className="font-bold text-[17px]" style={{ color: 'var(--color-ink)' }}>
                    {t('bell.title')}
                  </h3>
                  <div className="flex items-center gap-1">
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold transition-opacity hover:opacity-80"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        <Check size={13} /> {t('bell.read_all')}
                      </button>
                    )}
                    <button
                      onClick={() => setIsOpen(false)}
                      className="rounded-full p-1.5 text-gray-400 transition-colors hover:text-[var(--color-ink)]"
                      aria-label={t('common.close')}
                    >
                      <X size={17} />
                    </button>
                  </div>
                </div>

                <div className="notif-scroll overflow-y-auto pb-2" style={{ maxHeight: 'min(64vh, 28rem)' }}>
                  {notifications.map((n, i) => {
                    const { Icon, grad } = kindOf(n)
                    const unread = !n.is_read
                    const open = () => {
                      markAsRead(n.id)
                      setIsOpen(false)
                      openLink(n.link)
                    }
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={open}
                        className="notif-item notif-row flex w-full items-center gap-3 px-4 py-2.5 text-left"
                        style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
                      >
                        <div
                          className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full text-white"
                          style={{ background: grad, boxShadow: '0 4px 10px -4px rgba(0,0,0,0.35)' }}
                        >
                          <Icon size={22} strokeWidth={2.2} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className="truncate text-[15px]"
                              style={{ color: 'var(--color-ink)', fontWeight: unread ? 700 : 600 }}
                            >
                              {trNotifTitle(n.title, lang)}
                            </span>
                            <span
                              className="shrink-0 text-[11.5px]"
                              style={{ color: unread ? 'var(--color-primary)' : 'var(--color-muted, #9ca3af)' }}
                            >
                              {timeAgo(n.created_at, t)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className="line-clamp-2 text-[13.5px] leading-snug"
                              style={{ color: unread ? 'var(--color-ink)' : '#8b95a1', opacity: unread ? 0.8 : 1 }}
                            >
                              {messagePreview(trNotifMessage(n.message, lang, n.title))}
                            </p>
                            {unread && (
                              <span
                                className="h-[10px] w-[10px] shrink-0 rounded-full"
                                style={{ background: 'var(--color-primary)' }}
                                aria-label={t('bell.new', { n: 1 })}
                              />
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })}

                  {notifications.length === 0 && (
                    <div className="flex flex-col items-center gap-2 py-12 text-gray-500">
                      <div
                        className="flex h-16 w-16 items-center justify-center rounded-full"
                        style={{ background: 'var(--color-bg)' }}
                      >
                        <BellOff size={28} />
                      </div>
                      <p className="text-[15px] font-semibold">{t('bell.empty')}</p>
                      <p className="text-[13px] text-gray-400">{t('bell.empty_sub')}</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          <div
            className="fixed right-3 sm:right-5 left-3 sm:left-auto z-[9999] flex flex-col gap-2 sm:max-w-[22rem] sm:w-full pointer-events-none"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
            {activeToasts.map((toast) => {
              const { Icon, grad } = kindOf(toast)
              return (
                <div
                  key={toast.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    markAsRead(toast.id)
                    removeToast(toast.id)
                    openLink(toast.link)
                  }}
                  className="animate-notif-toast pointer-events-auto relative flex cursor-pointer items-center gap-3 overflow-hidden px-3.5 py-3"
                  style={{
                    background: 'rgba(24,26,32,0.92)',
                    backdropFilter: 'blur(16px) saturate(1.4)',
                    WebkitBackdropFilter: 'blur(16px) saturate(1.4)',
                    borderRadius: 16,
                    color: '#fff',
                    boxShadow: '0 18px 40px -12px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)',
                  }}
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ background: grad }}
                  >
                    <Icon size={20} strokeWidth={2.2} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="truncate text-[14px] font-bold">{trNotifTitle(toast.title, lang)}</h4>
                      <span className="shrink-0 text-[11px]" style={{ color: 'rgba(255,255,255,0.5)' }}>{t('bell.now')}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug" style={{ color: 'rgba(255,255,255,0.78)' }}>
                      {messagePreview(trNotifMessage(toast.message, lang, toast.title))}
                    </p>
                  </div>

                  <button
                    onClick={(e) => { e.stopPropagation(); removeToast(toast.id) }}
                    className="shrink-0 rounded-full p-1 transition-colors hover:text-white"
                    style={{ color: 'rgba(255,255,255,0.45)' }}
                    aria-label={t('common.close')}
                  >
                    <X size={14} />
                  </button>

                  <div
                    className="toast-bar absolute bottom-0 left-0 right-0 h-[2px]"
                    style={{ background: 'var(--color-primary)' }}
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
