'use client'

import { useEffect, useState } from 'react'
import { ChefHat, Bell, Package, UserX, X, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { fmtHM } from '@/lib/i18n/units'
import { fmtPrice, ORDER_COLS, type CanteenOrder, type OrderStatus } from '@/lib/canteen'

export type BoardOrder = CanteenOrder & { profiles?: { full_name: string | null } | { full_name: string | null }[] | null }
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const nameOf = (o: BoardOrder) => (Array.isArray(o.profiles) ? o.profiles[0]?.full_name : o.profiles?.full_name) || '—'

const COLS: { s: OrderStatus; key: Key; color: string }[] = [
  { s: 'new', key: 'co.col_new', color: RED },
  { s: 'preparing', key: 'co.col_preparing', color: '#d97706' },
  { s: 'ready', key: 'co.col_ready', color: '#16a34a' },
]

export default function OrdersBoard({ initial }: { initial: BoardOrder[] }) {
  const { t } = useI18n()
  const [orders, setOrders] = useState(initial)
  const [err, setErr] = useState('')
  const [fresh, setFresh] = useState<string | null>(null)
  const [nowTs, setNowTs] = useState(0)

  useEffect(() => {
    const supabase = createClient()
    const ch = supabase
      .channel('canteen-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'canteen_orders' }, async (p) => {
        const row = p.new as CanteenOrder
        if (!row?.id) return
        if (p.eventType === 'INSERT') {
          // имя заказчика подгружаем отдельно
          const { data } = await supabase.from('canteen_orders').select(`${ORDER_COLS}, profiles!canteen_orders_user_id_fkey(full_name)`).eq('id', row.id).single()
          setOrders((xs) => [...xs.filter((x) => x.id !== row.id), (data ?? row) as BoardOrder])
          setFresh(row.id)
          setTimeout(() => setFresh((f) => (f === row.id ? null : f)), 4000)
        } else {
          setOrders((xs) => xs.map((x) => (x.id === row.id ? { ...x, ...row } : x)))
        }
      })
      .subscribe()
    const tick = setInterval(() => setNowTs(Date.now()), 30000)
    const first = setTimeout(() => setNowTs(Date.now()), 0)
    return () => {
      supabase.removeChannel(ch)
      clearInterval(tick)
      clearTimeout(first)
    }
  }, [])

  async function set(id: string, status: OrderStatus) {
    setErr('')
    const prev = orders
    const was = orders.find((x) => x.id === id)?.status
    setOrders((xs) => xs.map((x) => (x.id === id ? { ...x, status } : x)))
    const supabase = createClient()
    // условие по прежнему статусу: если студент успел отменить заказ, ничего не перезапишем
    let q = supabase.from('canteen_orders').update({ status }).eq('id', id)
    if (was) q = q.eq('status', was)
    const { data, error } = await q.select('id')
    if (error || !data?.length) {
      setOrders(prev)
      setErr(error ? dbMsg(error.message, t) : t('fb.not_applied'))
    }
  }

  const done = orders.filter((o) => o.status === 'done')
  const revenue = done.reduce((s, o) => s + o.total, 0)

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('co.board')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('co.board_sub', { n: done.length, sum: fmtPrice(revenue) })}</p>
        </div>
      </div>
      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-sm">{err}</p>}

      <div className="grid gap-4 md:grid-cols-3">
        {COLS.map((c) => {
          const list = orders.filter((o) => o.status === c.s).sort((a, b) => a.pickup_at.localeCompare(b.pickup_at))
          return (
            <section key={c.s} className="space-y-2">
              <h2 className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {t(c.key)} <span className="text-sm font-normal text-gray-500">{list.length}</span></h2>
              {list.map((o) => {
                const late = nowTs > 0 && Date.parse(o.pickup_at) < nowTs && o.status !== 'ready'
                return (
                  <div key={o.id} className={`cn-in rounded-2xl border p-3 ${fresh === o.id ? 'cn-flash' : ''}`} style={{ ...surface, borderColor: late ? '#f97316' : 'var(--color-border)' }}>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-3xl font-black" style={{ color: c.color }}>{String(o.number).padStart(3, '0')}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{nameOf(o)}</span>
                        <span className={`inline-flex items-center gap-1 text-xs ${late ? 'font-semibold text-orange-600' : 'text-gray-500'}`}><Clock size={12} /> {t('co.to', { time: fmtHM(o.pickup_at) })}</span>
                      </span>
                      <span className="text-sm font-semibold">{fmtPrice(o.total)}</span>
                    </div>
                    <ul className="mt-2 space-y-0.5 text-sm">
                      {o.items.map((l) => <li key={l.id}>{l.emoji} {l.name} <b>×{l.qty}</b></li>)}
                    </ul>
                    {o.note && <p className="mt-1 rounded-lg px-2 py-1 text-xs" style={{ background: 'var(--tint-amber, #FEF3E2)' }}>💬 {o.note}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {o.status === 'new' && <button onClick={() => set(o.id, 'preparing')} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ background: '#d97706' }}><ChefHat size={14} /> {t('co.do_prepare')}</button>}
                      {(o.status === 'new' || o.status === 'preparing') && <button onClick={() => set(o.id, 'ready')} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ background: '#16a34a' }}><Bell size={14} /> {t('co.do_ready')}</button>}
                      {o.status === 'ready' && <button onClick={() => set(o.id, 'done')} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ background: RED }}><Package size={14} /> {t('co.do_done')}</button>}
                      {o.status === 'ready' && <button onClick={() => set(o.id, 'no_show')} className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs" style={{ borderColor: 'var(--color-border)' }}><UserX size={14} /> {t('co.do_no_show')}</button>}
                      {o.status !== 'ready' && <button onClick={() => set(o.id, 'cancelled')} className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs text-gray-500" style={{ borderColor: 'var(--color-border)' }}><X size={14} /> {t('co.do_cancel')}</button>}
                    </div>
                  </div>
                )
              })}
              {list.length === 0 && <p className="rounded-2xl border border-dashed px-3 py-6 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>{t('co.col_empty')}</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
