'use client'

import { useEffect, useRef, useState } from 'react'
import { ShoppingBag, X, Minus, Plus, Clock, CheckCircle2, ChefHat, Bell, Package } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { fmtHM } from '@/lib/i18n/units'
import Confetti from '@/app/ai/Confetti'
import { fmtPrice, ORDER_COLS, type CanteenItem, type CanteenOrder, type OrderStatus } from '@/lib/canteen'
import { almatyTimeIn } from '@/lib/dates'

const RED = 'var(--color-primary)'
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
export type Cart = Record<string, number>

// плавающая полоска корзины
export function CartBar({ cart, items, onOpen }: { cart: Cart; items: CanteenItem[]; onOpen: () => void }) {
  const { t } = useI18n()
  const lines = Object.entries(cart).filter(([, q]) => q > 0)
  if (!lines.length) return null
  const count = lines.reduce((s, [, q]) => s + q, 0)
  const total = lines.reduce((s, [id, q]) => s + (items.find((x) => x.id === id)?.price ?? 0) * q, 0)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <button onClick={onOpen} className="co-bar pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-left text-white shadow-xl" style={{ background: RED }}>
        <span key={count} className="co-pop flex h-9 w-9 items-center justify-center rounded-xl bg-white/20"><ShoppingBag size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t('co.bar', { n: count })}</span>
          <span className="block text-xs text-white/80">{t('co.bar_hint')}</span>
        </span>
        <span className="font-display text-lg font-bold">{fmtPrice(total)}</span>
      </button>
    </div>
  )
}

// оформление: состав, время получения, комментарий
export function Checkout({ cart, items, setCart, onClose, onPlaced, closeTime }: {
  cart: Cart; items: CanteenItem[]; setCart: (c: Cart) => void; onClose: () => void; onPlaced: (o: CanteenOrder) => void; closeTime: string | null
}) {
  const { t } = useI18n()
  const [mins, setMins] = useState<number | 'custom'>(15)
  const [time, setTime] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ item: items.find((x) => x.id === id), q })).filter((l) => l.item) as { item: CanteenItem; q: number }[]
  const total = lines.reduce((s, l) => s + l.item.price * l.q, 0)

  const setQ = (id: string, q: number) => setCart({ ...cart, [id]: Math.max(0, Math.min(5, q)) })

  async function place() {
    setErr('')
    // время получения: «через N минут» или конкретное время по Алматы (UTC+5)
    const now = new Date()
    const day = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' })
    const at = mins !== 'custom'
      ? new Date(now.getTime() + mins * 60000).toISOString()
      : /^\d{2}:\d{2}$/.test(time) ? new Date(`${day}T${time}:00+05:00`).toISOString() : null
    if (!at) return setErr(t('co.pick_time'))
    // своё время — не раньше чем через 5 минут (так же проверяет база)
    if (new Date(at).getTime() < now.getTime() + 5 * 60000) return setErr(t('co.time_past'))
    if (!lines.length) return onClose()
    setBusy(true)
    const supabase = createClient()
    const { data, error } = await supabase.rpc('place_canteen_order', { p_items: lines.map((l) => ({ id: l.item.id, qty: l.q })), p_pickup: at, p_note: note.trim() || null })
    if (error) {
      setBusy(false)
      return setErr(dbMsg(error.message, t))
    }
    const { data: o } = await supabase.from('canteen_orders').select(ORDER_COLS).eq('id', (data as { id: string }).id).single()
    setBusy(false)
    if (o) onPlaced(o as CanteenOrder)
  }

  return (
    <div className="app-modal fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="co-sheet max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl" style={{ background: 'var(--color-surface)' }} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{t('co.title')}</h2>
          <button onClick={onClose} aria-label={t('co.close')} className="rounded-full p-1.5 opacity-60 hover:opacity-100"><X size={18} /></button>
        </div>
        <div className="space-y-2">
          {lines.map(({ item, q }) => (
            <div key={item.id} className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-2xl">{item.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.name}</span>
                <span className="block text-xs text-gray-500">{fmtPrice(item.price)}</span>
              </span>
              <button onClick={() => setQ(item.id, q - 1)} className="flex h-8 w-8 items-center justify-center rounded-full border" style={{ borderColor: 'var(--color-border)' }} aria-label="−"><Minus size={14} /></button>
              <span className="w-5 text-center font-semibold">{q}</span>
              <button onClick={() => setQ(item.id, q + 1)} disabled={q >= 5} className="flex h-8 w-8 items-center justify-center rounded-full border disabled:opacity-40" style={{ borderColor: 'var(--color-border)' }} aria-label="+"><Plus size={14} /></button>
            </div>
          ))}
        </div>

        <p className="mb-2 mt-4 flex items-center gap-1.5 text-sm font-semibold"><Clock size={15} /> {t('co.when')}</p>
        <div className="flex flex-wrap gap-2">
          {[10, 15, 30, 60].map((m) => (
            <button key={m} onClick={() => setMins(m)} className="rounded-full border px-3 py-1.5 text-sm font-medium" style={mins === m ? { background: RED, color: '#fff', borderColor: RED } : { borderColor: 'var(--color-border)' }}>{t('co.in_min', { n: m })}</button>
          ))}
          <button onClick={() => setMins('custom')} className="rounded-full border px-3 py-1.5 text-sm font-medium" style={mins === 'custom' ? { background: RED, color: '#fff', borderColor: RED } : { borderColor: 'var(--color-border)' }}>{t('co.at_time')}</button>
          {mins === 'custom' && <input type="time" value={time} onChange={(e) => setTime(e.target.value)} min={almatyTimeIn(5)} max={closeTime ?? undefined} className="rounded-md border px-2 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)' }} />}
        </div>

        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t('co.note_ph')} className="mt-3 w-full rounded-md border px-3 py-2.5 text-sm" style={{ borderColor: 'var(--color-border)' }} />

        {err && <p className="ai-bad ai-tone mt-3 rounded-lg border px-3 py-2 text-sm">{err}</p>}

        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-gray-500">{t('co.pay_at')}</span>
          <span className="font-display text-xl font-bold">{fmtPrice(total)}</span>
        </div>
        <button disabled={busy || !lines.length} onClick={place} className="mt-3 w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60" style={{ background: RED }}>
          {busy ? t('co.sending') : t('co.place')}
        </button>
      </div>
    </div>
  )
}

const STEPS: { s: OrderStatus; icon: typeof Clock; key: Key }[] = [
  { s: 'new', icon: CheckCircle2, key: 'co.s_new' },
  { s: 'preparing', icon: ChefHat, key: 'co.s_preparing' },
  { s: 'ready', icon: Bell, key: 'co.s_ready' },
  { s: 'done', icon: Package, key: 'co.s_done' },
]

// номерок заказа со статусом в реальном времени
export function OrderTicket({ order, fresh }: { order: CanteenOrder; fresh?: boolean }) {
  const { t } = useI18n()
  const [err, setErr] = useState('')
  const idx = STEPS.findIndex((x) => x.s === order.status)
  const ready = order.status === 'ready'
  const dead = order.status === 'cancelled' || order.status === 'no_show'
  // заказ только что стал «готов» (пришло по realtime) — номерок «встряхивается», телефон коротко вибрирует
  const prevStatus = useRef(order.status)
  const [justReady, setJustReady] = useState(false)
  useEffect(() => {
    if (prevStatus.current !== 'ready' && order.status === 'ready') {
      setJustReady(true)
      try { navigator.vibrate?.([120, 60, 120]) } catch {}
      const tm = setTimeout(() => setJustReady(false), 1000)
      prevStatus.current = order.status
      return () => clearTimeout(tm)
    }
    prevStatus.current = order.status
  }, [order.status])

  async function cancel() {
    const supabase = createClient()
    const { error } = await supabase.rpc('cancel_canteen_order', { p_id: order.id })
    if (error) setErr(dbMsg(error.message, t))
  }

  return (
    <div className={`co-ticket relative overflow-hidden rounded-3xl border p-4 ${justReady ? 'co-just-ready' : ready ? 'co-ready' : ''}`} style={{ ...surface, borderColor: ready ? '#16a34a' : 'var(--color-border)' }}>
      {fresh && <Confetti burst={1} count={30} />}
      <div className="flex items-start gap-4">
        <div className="text-center">
          <p className="text-[11px] uppercase tracking-widest text-gray-500">{t('co.your_no')}</p>
          <p className="co-num font-display text-4xl font-black" style={{ color: dead ? 'var(--color-border)' : ready ? '#16a34a' : RED }}>{String(order.number).padStart(3, '0')}</p>
        </div>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">{ready ? t('co.ready_big') : dead ? t(order.status === 'cancelled' ? 'co.s_cancelled' : 'co.s_no_show') : t('co.pickup', { time: fmtHM(order.pickup_at) })}</p>
          <p className="truncate text-gray-500">{order.items.map((l) => `${l.emoji} ${l.name}${l.qty > 1 ? ` ×${l.qty}` : ''}`).join(', ')}</p>
          <p className="mt-0.5 font-semibold">{fmtPrice(order.total)} <span className="font-normal text-gray-500">· {t('co.pay_at')}</span></p>
        </div>
      </div>
      {!dead && (
        <div className="mt-4 grid grid-cols-4 gap-1">
          {STEPS.map((st, i) => (
            <div key={st.s} className="text-center">
              {/* полоска шага заполняется слева направо, когда заказ до него дошёл */}
              <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                <div className="co-seg-fill h-full rounded-full" style={{ transform: `scaleX(${i <= idx ? 1 : 0})`, transitionDelay: `${i <= idx ? i * 0.12 : 0}s`, background: ready || order.status === 'done' ? '#16a34a' : RED }} />
              </div>
              <st.icon size={15} className={`mx-auto mt-1.5 ${i === idx && !['done'].includes(order.status) ? 'co-step' : ''}`} style={{ color: i <= idx ? (ready || order.status === 'done' ? '#16a34a' : RED) : 'var(--color-border)' }} />
              <p className="text-[10px] text-gray-500">{t(st.key)}</p>
            </div>
          ))}
        </div>
      )}
      {order.status === 'new' && <button onClick={cancel} className="mt-3 text-xs text-gray-500 underline">{t('co.cancel')}</button>}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  )
}

// мои заказы: обновляются сами
export function useMyOrders(initial: CanteenOrder[], userId: string) {
  const [orders, setOrders] = useState(initial)
  useEffect(() => {
    const supabase = createClient()
    const ch = supabase
      .channel(`my-orders-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'canteen_orders', filter: `user_id=eq.${userId}` }, (p) => {
        const row = p.new as CanteenOrder
        if (!row?.id) return
        setOrders((xs) => [row, ...xs.filter((x) => x.id !== row.id)])
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [userId])
  return [orders, setOrders] as const
}
