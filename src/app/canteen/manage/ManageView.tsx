'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, Trash2, Star, Eye, EyeOff, Wand2, Save, CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { CATEGORIES, EMOJIS, SAMPLE_MENU, catOf, type CanteenItem, type CanteenSettings, type CanteenStatus, type CanteenCategory } from '@/lib/canteen'
import { inputClass, inputStyle } from '@/components/adminStyles'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const COLS = 'id, name, description, category, price, portion, emoji, status, on_menu, popular, sort, updated_at'
const STATUSES: { k: CanteenStatus; key: Key; cls: string }[] = [
  { k: 'in_stock', key: 'cn.have', cls: 'ai-ok' },
  { k: 'low', key: 'cn.low', cls: 'ai-warn' },
  { k: 'out', key: 'cn.out', cls: 'ai-bad' },
]

export default function ManageView({ initialItems, initialSettings }: { initialItems: CanteenItem[]; initialSettings: CanteenSettings | null }) {
  const { t } = useI18n()
  const [items, setItems] = useState(initialItems)
  const [s, setS] = useState<CanteenSettings | null>(initialSettings)
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', category: 'hot' as CanteenCategory, price: '', portion: '', emoji: '🍛', description: '' })
  const [pick, setPick] = useState(false)

  async function patch(id: string, upd: Partial<CanteenItem>) {
    setErr('')
    const prev = items
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...upd } : x)))
    const supabase = createClient()
    const { error } = await supabase.from('canteen_items').update(upd).eq('id', id)
    if (error) {
      setItems(prev)
      setErr(dbMsg(error.message, t))
    }
  }

  async function remove(id: string) {
    const supabase = createClient()
    const { error } = await supabase.from('canteen_items').delete().eq('id', id)
    if (error) return setErr(dbMsg(error.message, t))
    setItems((xs) => xs.filter((x) => x.id !== id))
  }

  async function add() {
    setErr('')
    const price = Math.round(Number(form.price))
    if (form.name.trim().length < 2 || !Number.isFinite(price) || price < 0) return setErr(t('cn.m_fill'))
    setBusy(true)
    const supabase = createClient()
    const { data, error } = await supabase.from('canteen_items').insert({
      name: form.name.trim().slice(0, 80), category: form.category, price: Math.min(price, 100000), emoji: form.emoji,
      portion: form.portion.trim().slice(0, 30) || null, description: form.description.trim().slice(0, 300) || null,
    }).select(COLS).single()
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setItems((xs) => [...xs, data as CanteenItem])
    setForm({ ...form, name: '', price: '', portion: '', description: '' })
  }

  async function fillSample() {
    setBusy(true)
    const supabase = createClient()
    const { data, error } = await supabase.from('canteen_items').insert(SAMPLE_MENU.map((x, i) => ({ ...x, sort: i }))).select(COLS)
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setItems((data || []) as CanteenItem[])
  }

  async function saveSettings() {
    if (!s) return
    setErr('')
    setBusy(true)
    const supabase = createClient()
    const { error } = await supabase.from('canteen_settings').update({
      open_time: s.open_time, close_time: s.close_time, days: s.days, mode: s.mode,
      pay_cash: s.pay_cash, pay_card: s.pay_card, pay_qr: s.pay_qr,
      pay_note: s.pay_note?.trim().slice(0, 300) || null, location: s.location?.trim().slice(0, 120) || null, announcement: s.announcement?.trim().slice(0, 300) || null,
    }).eq('id', 1)
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const counts = { in_stock: items.filter((x) => x.status === 'in_stock').length, low: items.filter((x) => x.status === 'low').length, out: items.filter((x) => x.status === 'out').length }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-8">
      <Link href="/canteen" className="inline-flex items-center gap-1 text-sm text-gray-500"><ArrowLeft size={15} /> {t('cn.m_back')}</Link>
      <div>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('cn.m_title')}</h1>
        <p className="mt-1 text-sm text-gray-500">{t('cn.m_sub', { a: counts.in_stock, b: counts.low, c: counts.out })}</p>
      </div>

      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-sm">{err}</p>}

      {/* объявление и режим — чаще всего нужны с телефона */}
      {s && (
        <section className="space-y-3 rounded-2xl border p-4" style={surface}>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['auto', 'open', 'closed'] as const).map((m) => (
              <button key={m} onClick={() => setS({ ...s, mode: m })} className="rounded-xl border px-3 py-2 text-sm font-medium"
                style={s.mode === m ? { background: RED, color: '#fff', borderColor: RED } : { borderColor: 'var(--color-border)' }}>{t(`cn.mode_${m}` as Key)}</button>
            ))}
          </div>
          <input value={s.announcement ?? ''} onChange={(e) => setS({ ...s, announcement: e.target.value })} maxLength={300} placeholder={t('cn.m_announce_ph')} className={inputClass} style={inputStyle} />
          <details className="group">
            <summary className="cursor-pointer text-sm font-medium" style={{ color: RED }}>{t('cn.m_hours_pay')}</summary>
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <input type="time" value={s.open_time.slice(0, 5)} onChange={(e) => setS({ ...s, open_time: e.target.value })} className="rounded-md border px-2 py-1.5" style={inputStyle} />
                —
                <input type="time" value={s.close_time.slice(0, 5)} onChange={(e) => setS({ ...s, close_time: e.target.value })} className="rounded-md border px-2 py-1.5" style={inputStyle} />
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const on = s.days.includes(d)
                    return (
                      <button key={d} onClick={() => setS({ ...s, days: on ? s.days.filter((x) => x !== d) : [...s.days, d].sort() })}
                        className="h-8 w-9 rounded-md border text-xs font-medium" style={on ? { background: RED, color: '#fff', borderColor: RED } : { borderColor: 'var(--color-border)' }}>{t(`cn.d${d}` as Key)}</button>
                    )
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
                {(['pay_cash', 'pay_card', 'pay_qr'] as const).map((k) => (
                  <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} className="h-4 w-4" /> {t(`cn.${k}` as Key)}</label>
                ))}
              </div>
              <input value={s.pay_note ?? ''} onChange={(e) => setS({ ...s, pay_note: e.target.value })} maxLength={300} placeholder={t('cn.m_paynote_ph')} className={inputClass} style={inputStyle} />
              <input value={s.location ?? ''} onChange={(e) => setS({ ...s, location: e.target.value })} maxLength={120} placeholder={t('cn.m_location_ph')} className={inputClass} style={inputStyle} />
            </div>
          </details>
          <button disabled={busy} onClick={saveSettings} className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}>
            {saved ? <CheckCircle2 size={16} /> : <Save size={16} />} {saved ? t('cn.m_saved') : t('cn.m_save')}
          </button>
        </section>
      )}

      {/* блюда */}
      {items.length === 0 && (
        <div className="rounded-2xl border p-5 text-center" style={surface}>
          <p className="text-4xl">🍽️</p>
          <p className="mt-2 text-sm text-gray-500">{t('cn.m_empty')}</p>
          <button disabled={busy} onClick={fillSample} className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium" style={surface}><Wand2 size={15} /> {t('cn.m_sample')}</button>
          <p className="mt-1 text-xs text-gray-400">{t('cn.m_sample_hint')}</p>
        </div>
      )}

      {CATEGORIES.filter((c) => items.some((x) => x.category === c.key)).map((c) => (
        <section key={c.key} className="space-y-2">
          <h2 className="font-semibold">{c.emoji} {t(`cn.c_${c.key}` as Key)}</h2>
          {items.filter((x) => x.category === c.key).map((x) => (
            <div key={x.id} className="rounded-2xl border p-3" style={{ ...surface, opacity: x.on_menu ? 1 : 0.55 }}>
              <div className="flex items-center gap-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-2xl" style={{ background: catOf(x.category).tint }}>{x.emoji}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{x.name}{x.portion ? <span className="ml-1 text-xs text-gray-500">{x.portion}</span> : null}</span>
                <input type="number" min={0} max={100000} defaultValue={x.price} aria-label={t('cn.m_price')}
                  onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v >= 0 && v !== x.price) patch(x.id, { price: Math.min(v, 100000) }) }}
                  className="w-24 rounded-md border px-2 py-1.5 text-right text-sm" style={inputStyle} />
                <span className="text-sm text-gray-500">₸</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {STATUSES.map((st) => (
                  <button key={st.k} onClick={() => patch(x.id, { status: st.k })}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${x.status === st.k ? `${st.cls} ai-tone` : ''}`}
                    style={x.status === st.k ? undefined : { borderColor: 'var(--color-border)' }}>{t(st.key)}</button>
                ))}
                <span className="flex-1" />
                <button onClick={() => patch(x.id, { popular: !x.popular })} title={t('cn.popular')} className="rounded-full p-1.5" style={{ color: x.popular ? '#d97706' : 'var(--color-border)' }}><Star size={17} fill={x.popular ? 'currentColor' : 'none'} /></button>
                <button onClick={() => patch(x.id, { on_menu: !x.on_menu })} title={x.on_menu ? t('cn.m_hide') : t('cn.m_show')} className="rounded-full p-1.5 text-gray-500">{x.on_menu ? <Eye size={17} /> : <EyeOff size={17} />}</button>
                <button onClick={() => remove(x.id)} title={t('cn.m_delete')} className="rounded-full p-1.5 text-gray-400 hover:text-red-600"><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
        </section>
      ))}

      {/* новое блюдо */}
      <section className="space-y-3 rounded-2xl border p-4" style={surface}>
        <h2 className="flex items-center gap-1.5 font-semibold"><Plus size={17} /> {t('cn.m_add')}</h2>
        <div className="flex gap-2">
          <button onClick={() => setPick((v) => !v)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-2xl" style={{ borderColor: 'var(--color-border)' }} aria-label={t('cn.m_emoji')}>{form.emoji}</button>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} placeholder={t('cn.m_name_ph')} className={inputClass} style={inputStyle} />
        </div>
        {pick && (
          <div className="flex flex-wrap gap-1">
            {EMOJIS.map((e) => (
              <button key={e} onClick={() => { setForm({ ...form, emoji: e }); setPick(false) }} className="h-9 w-9 rounded-lg text-xl hover:bg-black/5">{e}</button>
            ))}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as CanteenCategory })} className={inputClass} style={inputStyle}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.emoji} {t(`cn.c_${c.key}` as Key)}</option>)}
          </select>
          <input type="number" min={0} max={100000} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder={t('cn.m_price_ph')} className={inputClass} style={inputStyle} />
          <input value={form.portion} onChange={(e) => setForm({ ...form, portion: e.target.value })} maxLength={30} placeholder={t('cn.m_portion_ph')} className={inputClass} style={inputStyle} />
        </div>
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} placeholder={t('cn.m_desc_ph')} className={inputClass} style={inputStyle} />
        <button disabled={busy} onClick={add} className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}>{t('cn.m_add_btn')}</button>
      </section>
    </div>
  )
}
