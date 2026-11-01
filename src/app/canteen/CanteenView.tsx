'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Search, Clock, MapPin, Banknote, CreditCard, QrCode, Megaphone, Settings2, Flame, Plus, ShoppingBag } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { CATEGORIES, catOf, fmtPrice, openState, PREORDER, ACTIVE, type CanteenItem, type CanteenSettings, type CanteenCategory, type OpenState, type CanteenOrder } from '@/lib/canteen'
import { CartBar, Checkout, OrderTicket, useMyOrders, type Cart } from './Preorder'
import CoffeeCup from './CoffeeCup'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const FLOAT = ['🍛', '🥟', '🥐', '🍲', '🥗', '🍰', '🧃', '🍵']
const ORDER: Record<string, number> = { in_stock: 0, low: 1, out: 2 }

export default function CanteenView({ initialItems, settings, canManage, canOrder, userId, initialOrders }: { initialItems: CanteenItem[]; settings: CanteenSettings | null; canManage: boolean; canOrder: boolean; userId: string; initialOrders: CanteenOrder[] }) {
  const { t } = useI18n()
  const [items, setItems] = useState(initialItems)
  const [cat, setCat] = useState<CanteenCategory | 'all'>('all')
  const [q, setQ] = useState('')
  const [onlyHave, setOnlyHave] = useState(false)
  const [state, setState] = useState<OpenState | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [cart, setCart] = useState<Cart>({})
  const [checkout, setCheckout] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  const [orders, setOrders] = useMyOrders(initialOrders, userId)
  const active = orders.filter((o) => ACTIVE.includes(o.status))

  // открыто ли сейчас — считаем в браузере по времени Алматы и обновляем раз в 30 секунд
  useEffect(() => {
    if (!settings) return
    const tick = () => setState(openState(settings, new Date()))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 30000)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [settings])

  // меню обновляется у всех сразу: столовая отметила «закончилось» — карточка меняется без перезагрузки
  useEffect(() => {
    const supabase = createClient()
    const ch = supabase
      .channel('canteen-menu')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'canteen_items' }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: string }).id
          setItems((xs) => xs.filter((x) => x.id !== id))
          return
        }
        const row = p.new as CanteenItem
        setItems((xs) => {
          const rest = xs.filter((x) => x.id !== row.id)
          return row.on_menu ? [...rest, row] : rest
        })
        setFlash(row.id)
        setTimeout(() => setFlash((f) => (f === row.id ? null : f)), 1600)
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [])

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const x of items) m[x.category] = (m[x.category] ?? 0) + 1
    return m
  }, [items])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items
      .filter((x) => (cat === 'all' || x.category === cat) && (!onlyHave || x.status !== 'out') && (!s || x.name.toLowerCase().includes(s) || (x.description ?? '').toLowerCase().includes(s)))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || Number(b.popular) - Number(a.popular) || a.sort - b.sort || a.name.localeCompare(b.name))
  }, [items, cat, q, onlyHave])

  const popular = items.filter((x) => x.popular && x.status !== 'out').slice(0, 4)
  const haveCount = items.filter((x) => x.status !== 'out').length

  const statusLine = !settings || !state
    ? null
    : state.open
      ? { ok: true, text: state.soon ? t('cn.closes_soon', { time: state.closesAt ?? '' }) : state.closesAt ? t('cn.open_until', { time: state.closesAt }) : t('cn.open') }
      : { ok: false, text: state.opensAt ? t('cn.opens_at', { time: state.opensAt }) : t('cn.closed') }

  const pays = settings
    ? [
        settings.pay_cash && { icon: Banknote, label: t('cn.pay_cash') },
        settings.pay_card && { icon: CreditCard, label: t('cn.pay_card') },
        settings.pay_qr && { icon: QrCode, label: t('cn.pay_qr') },
      ].filter(Boolean) as { icon: typeof Banknote; label: string }[]
    : []

  return (
    <div className={`mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8 ${Object.values(cart).some(Boolean) ? 'pb-28 sm:pb-28' : ''}`}>
      {/* шапка с анимацией */}
      <section className="cn-hero relative overflow-hidden rounded-3xl border p-5 sm:p-7" style={{ borderColor: 'var(--color-border)' }}>
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {FLOAT.map((e, i) => (
            <span key={i} className="cn-float absolute select-none" style={{ left: `${52 + ((i * 37) % 44)}%`, top: `${8 + ((i * 53) % 78)}%`, animationDelay: `${i * -1.3}s`, fontSize: 22 + ((i * 7) % 18) }}>{e}</span>
          ))}
        </div>
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}>{t('cn.kicker')}</p>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">{t('cn.title')}</h1>
            <p className="mt-1 text-sm text-gray-500">{t('cn.sub', { n: haveCount })}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {statusLine && (
                <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium ${statusLine.ok ? 'ai-ok ai-tone' : 'ai-bad ai-tone'}`}>
                  <span className={`h-2 w-2 rounded-full ${statusLine.ok ? 'cn-dot' : ''}`} style={{ background: 'currentColor' }} /> {statusLine.text}
                </span>
              )}
              {settings && (
                <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs text-gray-500" style={surface}>
                  <Clock size={13} /> {settings.open_time.slice(0, 5)}–{settings.close_time.slice(0, 5)} · {settings.days.map((d) => t(`cn.d${d}` as Key)).join(', ')}
                </span>
              )}
              {settings?.location && (
                <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs text-gray-500" style={surface}><MapPin size={13} /> {settings.location}</span>
              )}
              {canManage && (
                <Link href="/canteen/manage" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-white" style={{ background: RED }}><Settings2 size={13} /> {t('cn.manage')}</Link>
              )}
            </div>
          </div>
          <div className="mx-auto shrink-0 sm:mx-0" style={{ color: '#8a7768' }}><CoffeeCup size={130} /></div>
        </div>
      </section>

      {settings?.announcement && (
        <p className="cn-in flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm" style={{ ...surface, borderColor: '#f4c27a' }}>
          <Megaphone size={17} className="mt-px shrink-0" style={{ color: '#d97706' }} /> {settings.announcement}
        </p>
      )}

      {/* мои заказы */}
      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-1.5 font-semibold"><ShoppingBag size={17} style={{ color: RED }} /> {t('co.my')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {active.map((o) => <OrderTicket key={o.id} order={o} fresh={fresh === o.id} />)}
          </div>
        </section>
      )}
      {canOrder && state?.open && active.length === 0 && (
        <p className="cn-in flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm" style={surface}>
          <span className="text-xl">⚡</span> {t('co.promo')}
        </p>
      )}

      {/* популярное */}
      {popular.length > 0 && cat === 'all' && !q && (
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 font-semibold"><Flame size={17} style={{ color: '#ea580c' }} /> {t('cn.popular')}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {popular.map((x, i) => (
              <div key={x.id} className="cn-in cn-pop rounded-2xl border p-3 text-center" style={{ ...surface, animationDelay: `${i * 0.07}s` }}>
                <div className="cn-bob mx-auto flex h-16 w-16 items-center justify-center rounded-full text-4xl" style={{ background: catOf(x.category).tint, animationDelay: `${i * 0.4}s` }}>{x.emoji}</div>
                <p className="mt-2 truncate text-sm font-semibold">{x.name}</p>
                <p className="font-display text-lg font-bold" style={{ color: RED }}>{fmtPrice(x.price)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* категории и поиск */}
      <div className="sticky top-0 z-10 -mx-4 space-y-2 px-4 py-2 sm:mx-0 sm:px-0" style={{ background: 'color-mix(in srgb, var(--color-bg, var(--color-surface)) 85%, transparent)', backdropFilter: 'blur(8px)' }}>
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <button onClick={() => setCat('all')} className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium" style={cat === 'all' ? { background: RED, color: '#fff' } : surface}>{t('cn.all')}</button>
          {CATEGORIES.filter((c) => counts[c.key]).map((c) => (
            <button key={c.key} onClick={() => setCat(c.key)} className="shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium"
              style={cat === c.key ? { background: RED, color: '#fff', borderColor: RED } : surface}>
              <span className="mr-1">{c.emoji}</span>{t(`cn.c_${c.key}` as Key)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cn.search')} className="w-full rounded-full border py-2 pl-9 pr-3 text-sm" style={surface} />
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-sm">
            <input type="checkbox" checked={onlyHave} onChange={(e) => setOnlyHave(e.target.checked)} className="h-4 w-4 accent-[var(--color-primary)]" />
            {t('cn.only_have')}
          </label>
        </div>
      </div>

      {/* кофейня */}
      {cat === 'coffee' && (
        <div className="cn-in flex items-center gap-4 rounded-2xl border p-4" style={{ ...surface, background: 'linear-gradient(135deg, #3B2417, #6B3E22)', color: '#FBEFE3', borderColor: '#6B3E22' }}>
          <div style={{ color: '#F3DCC5' }}><CoffeeCup size={84} /></div>
          <div>
            <p className="font-display text-xl font-bold">{t('cn.coffee_title')}</p>
            <p className="text-sm opacity-80">{t('cn.coffee_sub')}</p>
          </div>
        </div>
      )}

      {/* меню */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((x, i) => {
          const c = catOf(x.category)
          const out = x.status === 'out'
          return (
            <article key={x.id} className={`cn-in cn-card relative flex items-center gap-3 overflow-hidden rounded-2xl border p-3 ${flash === x.id ? 'cn-flash' : ''}`}
              style={{ ...surface, animationDelay: `${Math.min(i, 12) * 0.04}s`, opacity: out ? 0.55 : 1 }}>
              <div className={`cn-emoji flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-4xl ${out ? 'grayscale' : ''}`} style={{ background: c.tint }}>{x.emoji}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{x.name}{x.popular && !out && <span className="ml-1" title={t('cn.popular')}>🔥</span>}</p>
                <p className="truncate text-xs text-gray-500">{[x.portion, x.description].filter(Boolean).join(' · ') || t(`cn.c_${x.category}` as Key)}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-display text-lg font-bold" style={{ color: out ? 'var(--color-ink)' : RED, textDecoration: out ? 'line-through' : 'none' }}>{fmtPrice(x.price)}</span>
                  {x.status === 'low' && <span className="ai-warn ai-tone inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"><span className="cn-dot h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />{t('cn.low')}</span>}
                  {out && <span className="ai-bad ai-tone rounded-full border px-2 py-0.5 text-[11px] font-medium">{t('cn.out')}</span>}
                  {x.status === 'in_stock' && <span className="ai-ok ai-tone rounded-full border px-2 py-0.5 text-[11px] font-medium">{t('cn.have')}</span>}
                </div>
              </div>
              {canOrder && state?.open && !out && PREORDER.includes(x.category) && (
                <button onClick={() => setCart((c) => ({ ...c, [x.id]: Math.min(5, (c[x.id] ?? 0) + 1) }))} aria-label={t('co.add')}
                  className="co-add relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow" style={{ background: RED }}>
                  <Plus size={18} />
                  {cart[x.id] ? <span key={cart[x.id]} className="co-pop absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold" style={{ color: RED, boxShadow: '0 0 0 2px ' + 'var(--color-primary)' }}>{cart[x.id]}</span> : null}
                </button>
              )}
            </article>
          )
        })}
      </div>
      {shown.length === 0 && (
        <div className="py-10 text-center">
          <p className="cn-bob text-5xl">🍽️</p>
          <p className="mt-2 text-sm text-gray-500">{items.length === 0 ? t('cn.empty') : t('cn.nothing')}</p>
        </div>
      )}

      <CartBar cart={cart} items={items} onOpen={() => setCheckout(true)} />
      {checkout && (
        <Checkout cart={cart} items={items} setCart={setCart} closeTime={settings?.close_time.slice(0, 5) ?? null} onClose={() => setCheckout(false)}
          onPlaced={(o) => { setOrders((xs) => [o, ...xs.filter((x) => x.id !== o.id)]); setFresh(o.id); setCart({}); setCheckout(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
      )}

      {/* оплата */}
      {settings && (
        <section className="cn-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-2 font-semibold">{t('cn.pay_title')}</h2>
          <div className="flex flex-wrap gap-2">
            {pays.map((p) => (
              <span key={p.label} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
                <p.icon size={18} style={{ color: RED }} /> {p.label}
              </span>
            ))}
          </div>
          {settings.pay_note && <p className="mt-2 text-sm text-gray-500">{settings.pay_note}</p>}
          <p className="mt-2 text-xs text-gray-400">{t('cn.pay_hint')}</p>
        </section>
      )}
    </div>
  )
}
