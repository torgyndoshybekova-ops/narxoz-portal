'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Wrench, X, CheckCircle2, Footprints, MapPin, ImagePlus, ThumbsUp, ThumbsDown, Plus, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify } from '@/lib/notify'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { fmtAlmaty, surface } from '@/lib/health'
import { TECH_ACTIVE, TECH_KINDS, TECH_KIND_EMOJI, EQUIP_EMOJI, type Equipment, type Room, type TechKind, type TechTicket } from '@/lib/tech'

const STEP: Record<string, number> = { new: 0, accepted: 1, arrived: 2 }
const BLUE = '#2563EB'
const MAX_PHOTO = 5 * 1024 * 1024

export default function TechCallView({ me, allowed, tickets, rooms, equipment }: {
  me: string; allowed: boolean; tickets: TechTicket[]; rooms: Room[]; equipment: Equipment[]
}) {
  const { t } = useI18n()
  const router = useRouter()
  const active = tickets.filter((c) => TECH_ACTIVE.includes(c.status))
  const past = tickets.filter((c) => !TECH_ACTIVE.includes(c.status))
  const [showForm, setShowForm] = useState(active.length === 0)
  const [room, setRoom] = useState('')
  const [kind, setKind] = useState<TechKind>('projector')
  const [equipId, setEquipId] = useState('')
  const [urgent, setUrgent] = useState(false)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [rateNote, setRateNote] = useState<Record<string, string>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  // «сейчас» для подписи «N мин назад» — обновляется раз в 30 секунд
  const [now, setNow] = useState(() => Date.now())

  // устройства выбранного кабинета (если кабинет есть в списке)
  const roomRow = rooms.find((r) => r.name.toLowerCase() === room.trim().toLowerCase())
  const roomEquip = useMemo(() => (roomRow ? equipment.filter((e) => e.room_id === roomRow.id) : []), [roomRow, equipment])

  // статус своих заявок обновляется сам (техник нажал «Иду» / «Починил»)
  useEffect(() => {
    const sb = createClient()
    const ch = sb
      .channel(`tech-${me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tech_tickets', filter: `created_by=eq.${me}` }, () => router.refresh())
      .subscribe()
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      sb.removeChannel(ch)
      clearInterval(iv)
    }
  }, [me, router])

  async function send() {
    setErr('')
    if (!room.trim()) return setErr(t('tc.need_room'))
    setBusy(true)
    const sb = createClient()
    let path: string | null = null
    if (photo) {
      const ext = (photo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg'
      path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const up = await sb.storage.from('tech').upload(path, photo, { contentType: photo.type || 'image/jpeg' })
      if (up.error) {
        setBusy(false)
        return setErr(dbMsg(up.error.message, t))
      }
    }
    const { error } = await sb.rpc('tech_ticket_create', {
      p_room: room.trim(), p_kind: kind, p_urgent: urgent, p_note: note.trim() || null, p_photo: path, p_equipment: equipId || null,
    })
    if (error && path) await sb.storage.from('tech').remove([path]).catch(() => {}) // заявка не создалась — фото не нужно
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setNote('')
    setPhoto(null)
    setEquipId('')
    setUrgent(false)
    setShowForm(false)
    router.refresh()
  }

  async function cancel(id: string) {
    if (!confirm(t('tc.cancel_q'))) return
    const { error } = await createClient().rpc('tech_ticket_cancel', { p_id: id })
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  async function rate(id: string, good: boolean) {
    const { error } = await createClient().rpc('tech_ticket_rate', { p_id: id, p_good: good, p_note: rateNote[id]?.trim() || null })
    if (error) return setErr(dbMsg(error.message, t))
    notify(t('tc.thanks'))
    router.refresh()
  }

  const mins = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: BLUE }}>
          <Wrench size={22} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('tc.call_title')}</h1>
          <p className="text-sm text-gray-500">{t('tc.call_sub')}</p>
        </div>
      </div>

      {!allowed && <div className="rounded-lg border p-4 text-sm text-gray-600" style={surface}>{t('tc.not_allowed')}</div>}

      {allowed && active.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-gray-500">{t('tc.active')}</h2>
          {active.map((c) => (
            <div key={c.id} className="space-y-3 rounded-xl border-2 p-4" style={{ borderColor: BLUE, background: 'var(--color-surface)' }}>
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <MapPin size={15} /> {c.room} · {TECH_KIND_EMOJI[c.kind]} {t(`tc.k_${c.kind}`)}
                  {c.urgent && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">{t('tc.q_urgent')}</span>}
                </p>
                <span className="shrink-0 text-xs text-gray-500">{t('tc.waited', { m: mins(c.created_at) })}</span>
              </div>
              <ol className="grid grid-cols-3 gap-2 text-center text-xs">
                {(['new', 'accepted', 'arrived'] as const).map((s, i) => {
                  const on = STEP[c.status] >= i
                  const Icon = i === 0 ? Wrench : i === 1 ? Footprints : CheckCircle2
                  return (
                    <li key={s} className={`rounded-lg border px-2 py-3 ${on && STEP[c.status] === i ? 'help-pulse' : ''}`}
                      style={{ borderColor: on ? BLUE : 'var(--color-border)', background: on ? 'rgba(37,99,235,.08)' : 'transparent', color: on ? '#1D4ED8' : undefined }}>
                      <Icon size={18} className="mx-auto mb-1" />
                      {t(`tc.s_${s}`)}
                    </li>
                  )
                })}
              </ol>
              {c.status !== 'arrived' && (
                <button type="button" onClick={() => cancel(c.id)} className="inline-flex items-center gap-1.5 text-sm text-gray-500 underline-offset-2 hover:underline">
                  <X size={14} /> {t('tc.cancel')}
                </button>
              )}
            </div>
          ))}
          {!showForm && active.length < 3 && (
            <button type="button" onClick={() => setShowForm(true)} className="inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: BLUE }}>
              <Plus size={15} /> {t('tc.new_one')}
            </button>
          )}
        </section>
      )}

      {allowed && showForm && (
        <section className="space-y-4 rounded-xl border p-5" style={surface}>
          <label className="block text-sm font-medium">
            {t('tc.room')}
            <input value={room} onChange={(e) => { setRoom(e.target.value); setEquipId('') }} maxLength={40} list="tech-rooms" placeholder={t('tc.room_ph')} className={`${inputClass} mt-1.5`} style={inputStyle} />
            <datalist id="tech-rooms">
              {rooms.map((r) => <option key={r.id} value={r.name}>{r.building ?? ''}</option>)}
            </datalist>
          </label>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('tc.what')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TECH_KINDS.map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className="rounded-lg border px-3 py-2.5 text-left text-sm"
                  style={{ borderColor: kind === k ? BLUE : 'var(--color-border)', background: kind === k ? 'rgba(37,99,235,.08)' : 'transparent' }}>
                  {TECH_KIND_EMOJI[k]} {t(`tc.k_${k}`)}
                </button>
              ))}
            </div>
          </div>
          {roomEquip.length > 0 && (
            <label className="block text-sm font-medium">
              {t('tc.equip')}
              <select value={equipId} onChange={(e) => setEquipId(e.target.value)} className={`${inputClass} mt-1.5`} style={inputStyle}>
                <option value="">{t('tc.equip_none')}</option>
                {roomEquip.map((e) => <option key={e.id} value={e.id}>{EQUIP_EMOJI[e.kind]} {e.name}{e.inv_number ? ` · ${e.inv_number}` : ''}</option>)}
              </select>
            </label>
          )}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: urgent ? '#DC2626' : 'var(--color-border)', background: urgent ? 'rgba(220,38,38,.06)' : 'transparent' }}>
            <span className="font-medium">🔴 {t('tc.urgent')}</span>
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-5 w-5 accent-red-600" />
          </label>
          <label className="block text-sm font-medium">
            {t('tc.note')}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={`${inputClass} mt-1.5`} style={inputStyle} />
          </label>
          <div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/heic" capture="environment" className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                e.target.value = ''
                if (f && f.size > MAX_PHOTO) return setErr(t('tc.photo_big'))
                setPhoto(f)
              }} />
            {photo ? (
              <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                <ImagePlus size={16} className="shrink-0 opacity-60" />
                <span className="min-w-0 flex-1 truncate">{photo.name}</span>
                <button type="button" onClick={() => setPhoto(null)} className="rounded-full p-1 opacity-60 hover:opacity-100" aria-label="×"><X size={14} /></button>
              </div>
            ) : (
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 text-sm font-medium" style={{ color: BLUE }}>
                <ImagePlus size={16} /> {t('tc.photo')}
              </button>
            )}
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button type="button" onClick={send} disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-4 text-lg font-semibold text-white disabled:opacity-60"
            style={{ background: urgent ? '#DC2626' : BLUE }}>
            {busy ? <Loader2 size={22} className="animate-spin" /> : <Wrench size={22} />} {t('tc.send')}
          </button>
        </section>
      )}
      {allowed && !showForm && err && <p className="text-sm text-red-600">{err}</p>}

      {past.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('tc.history')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {past.map((c) => {
              const canRate = (c.status === 'fixed' || c.status === 'cannot_fix') && c.rating === null
              return (
                <li key={c.id} className="space-y-2 px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{TECH_KIND_EMOJI[c.kind]} {c.room} · {t(`tc.k_${c.kind}`)}</span>
                    <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(c.created_at)} · {t(`tc.s_${c.status}`)}</span>
                  </div>
                  {c.outcome && <p className="text-xs text-gray-500">🛠 {c.outcome}</p>}
                  {canRate && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg p-2" style={{ background: 'var(--color-bg)' }}>
                      <span className="text-xs font-medium">{t('tc.rate_q')}</span>
                      <input value={rateNote[c.id] ?? ''} onChange={(e) => setRateNote((r) => ({ ...r, [c.id]: e.target.value }))} maxLength={300}
                        placeholder={t('tc.rate_note')} className="min-w-0 flex-1 rounded-md border bg-transparent px-2 py-1.5 text-sm outline-none" style={{ borderColor: 'var(--color-border)' }} />
                      <button type="button" onClick={() => rate(c.id, true)} className="rounded-md border p-2 hover:bg-green-500/10" style={{ borderColor: 'var(--color-border)' }} aria-label="👍"><ThumbsUp size={16} className="text-green-600" /></button>
                      <button type="button" onClick={() => rate(c.id, false)} className="rounded-md border p-2 hover:bg-red-500/10" style={{ borderColor: 'var(--color-border)' }} aria-label="👎"><ThumbsDown size={16} className="text-red-600" /></button>
                    </div>
                  )}
                  {c.rating !== null && <p className="text-xs text-gray-500">{c.rating === 1 ? t('tc.rated_good') : t('tc.rated_bad')}{c.rating_note ? ` — ${c.rating_note}` : ''}</p>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
