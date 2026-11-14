'use client'

import { useCallback, useEffect, useState } from 'react'
import qrcode from 'qrcode-generator'
import { QrCode, X, Maximize2, UserPlus, Trash2, Star, Lock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtHM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from './adminStyles'

type Row = { user_id: string; method: string; created_at: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null }
type Student = { id: string; full_name: string | null }
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)

function qrSvg(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
}

// Отметка участников: QR-код на экране, живой список отметившихся, ручная отметка и баллы за участие.
export default function CheckinPanel({ eventId, initialPoints, title }: { eventId: string; initialPoints: number; title: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState<{ code: string; until: string; url: string } | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [points, setPoints] = useState(initialPoints)
  const [pointsSaved, setPointsSaved] = useState(true)
  const [minutes, setMinutes] = useState(30)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Student[]>([])
  const [big, setBig] = useState(false)
  const [err, setErr] = useState('')
  const [nowTs, setNowTs] = useState(0)

  const linkFor = (code: string) => `${window.location.origin}/events/checkin?e=${eventId}&c=${code}`

  const loadRows = useCallback(async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from('event_checkins')
      .select('user_id, method, created_at, profiles!event_checkins_user_id_fkey(full_name)')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false })
    setRows((data || []) as unknown as Row[])
  }, [eventId])

  async function expand() {
    setOpen(true)
    const supabase = createClient()
    const { data } = await supabase.from('event_checkin_keys').select('code, open_until').eq('event_id', eventId).maybeSingle()
    if (data) setKey({ code: data.code, until: data.open_until, url: linkFor(data.code) })
    setNowTs(Date.now())
    await loadRows()
  }

  // пока отметка открыта — обновляем список каждые 5 секунд
  useEffect(() => {
    if (!open) return
    const id = setInterval(() => {
      setNowTs(Date.now())
      loadRows()
    }, 5000)
    return () => clearInterval(id)
  }, [open, loadRows])

  const active = !!key && nowTs > 0 && Date.parse(key.until) > nowTs

  // меняющийся QR: новый код каждые 30 секунд — фото кода, отправленное другу, быстро перестаёт работать
  useEffect(() => {
    if (!open || !active) return
    const id = setInterval(async () => {
      const supabase = createClient()
      const { data } = await supabase.rpc('rotate_event_checkin', { p_event: eventId })
      if (data) {
        const d = data as { code: string; open_until: string }
        setKey({ code: d.code, until: d.open_until, url: `${window.location.origin}/events/checkin?e=${eventId}&c=${d.code}` })
      }
    }, 30000)
    return () => clearInterval(id)
  }, [open, active, eventId])

  async function start() {
    setErr('')
    const supabase = createClient()
    const { data, error } = await supabase.rpc('open_event_checkin', { p_event: eventId, p_minutes: minutes })
    if (error) return setErr(dbMsg(error.message, t))
    const d = data as { code: string; open_until: string }
    setKey({ code: d.code, until: d.open_until, url: linkFor(d.code) })
    setNowTs(Date.now())
  }

  async function stop() {
    const supabase = createClient()
    const { error } = await supabase.rpc('close_event_checkin', { p_event: eventId })
    if (error) return setErr(dbMsg(error.message, t))
    setKey((k) => (k ? { ...k, until: new Date().toISOString() } : k))
    setBig(false)
  }

  async function savePoints() {
    setErr('')
    const supabase = createClient()
    const { data, error } = await supabase.from('events').update({ points }).eq('id', eventId).select('id')
    if (error) return setErr(dbMsg(error.message, t))
    if (!data?.length) return setErr(t('fb.not_applied'))
    setPointsSaved(true)
  }

  async function search(v: string) {
    setQ(v)
    if (v.trim().length < 2) return setFound([])
    const supabase = createClient()
    const { data } = await supabase.from('profiles').select('id, full_name').eq('role', 'student').ilike('full_name', `%${v.trim()}%`).order('full_name').limit(8)
    setFound((data || []) as Student[])
  }

  async function addManual(s: Student) {
    setErr('')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.from('event_checkins').insert({ event_id: eventId, user_id: s.id, method: 'manual', marked_by: user?.id })
    if (error && !/duplicate|23505/.test(error.message + error.code)) return setErr(dbMsg(error.message, t))
    setQ('')
    setFound([])
    loadRows()
  }

  async function remove(userId: string) {
    const supabase = createClient()
    const { error } = await supabase.from('event_checkins').delete().eq('event_id', eventId).eq('user_id', userId)
    if (error) return setErr(dbMsg(error.message, t))
    loadRows()
  }

  if (!open) {
    return (
      <button onClick={expand} className="mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
        <QrCode size={14} /> {t('edu.ci_manage')}
      </button>
    )
  }

  const svg = key ? qrSvg(key.url) : ''

  return (
    <div className="ai-in mt-2 space-y-3 rounded-2xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><QrCode size={16} style={{ color: 'var(--color-primary)' }} /> {t('edu.ci_title')}</p>
        <button onClick={() => setOpen(false)} aria-label={t('edu.close')} className="rounded-full p-1 opacity-60 hover:opacity-100"><X size={16} /></button>
      </div>

      {/* баллы */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Star size={15} style={{ color: '#d97706' }} />
        <span>{t('edu.ci_points')}</span>
        <input type="number" min={0} max={20} value={points} onChange={(e) => { setPoints(Math.max(0, Math.min(20, Number(e.target.value) || 0))); setPointsSaved(false) }}
          className="w-16 rounded-md border px-2 py-1 text-sm" style={inputStyle} />
        {!pointsSaved && <button onClick={savePoints} className="rounded-md px-2.5 py-1 text-xs font-medium text-white" style={{ background: 'var(--color-primary)' }}>{t('edu.save')}</button>}
      </div>

      {/* QR */}
      {active && key ? (
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:items-start">
          <div className="w-40 shrink-0 rounded-xl bg-white p-1.5" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="min-w-0 flex-1 space-y-1.5 text-sm">
            <p>{t('edu.ci_scan')}</p>
            <p>{t('edu.ci_code')} <span className="font-mono text-lg font-bold tracking-widest">{key.code}</span></p>
            <p className="text-xs text-gray-500">{t('edu.ci_until', { time: fmtHM(key.until) })}</p>
            <p className="text-xs text-gray-500">{t('edu.ci_rotate')}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button onClick={() => setBig(true)} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}><Maximize2 size={13} /> {t('edu.ci_big')}</button>
              <button onClick={stop} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}><Lock size={13} /> {t('edu.ci_stop')}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="rounded-md border px-2 py-1.5 text-sm" style={inputStyle}>
            {[15, 30, 60, 120].map((m) => <option key={m} value={m}>{t('edu.ci_min', { n: m })}</option>)}
          </select>
          <button onClick={start} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
            <QrCode size={15} /> {key ? t('edu.ci_reopen') : t('edu.ci_open')}
          </button>
        </div>
      )}

      {/* ручная отметка */}
      <div className="relative">
        <div className="flex items-center gap-2">
          <UserPlus size={15} className="shrink-0 text-gray-500" />
          <input value={q} onChange={(e) => search(e.target.value)} placeholder={t('edu.ci_manual_ph')} className={inputClass} style={inputStyle} />
        </div>
        {found.length > 0 && (
          <div className="absolute left-6 right-0 z-10 mt-1 overflow-hidden rounded-xl border shadow-lg" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
            {found.map((s) => (
              <button key={s.id} onClick={() => addManual(s)} className="block w-full px-3 py-2 text-left text-sm hover:bg-black/5">{s.full_name || '—'}</button>
            ))}
          </div>
        )}
      </div>

      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-xs">{err}</p>}

      {/* список */}
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('edu.ci_list', { n: rows.length })}</p>
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {rows.map((r) => (
            <div key={r.user_id} className="ai-in flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm" style={{ borderColor: 'var(--color-border)' }}>
              <span className="min-w-0 flex-1 truncate">{one(r.profiles)?.full_name || '—'}</span>
              <span className="shrink-0 text-[11px] text-gray-500">{r.method === 'manual' ? t('edu.ci_manual') : 'QR'} · {fmtHM(r.created_at)}</span>
              <button onClick={() => remove(r.user_id)} aria-label={t('edu.remove')} className="shrink-0 opacity-50 hover:opacity-100"><Trash2 size={14} /></button>
            </div>
          ))}
          {rows.length === 0 && <p className="text-xs text-gray-400">{t('edu.ci_none')}</p>}
        </div>
      </div>

      {/* большой QR для проектора */}
      {big && active && key && (
        <div className="app-modal fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-white p-6 text-black" onClick={() => setBig(false)}>
          <p className="text-center text-2xl font-bold">{title}</p>
          <div className="w-[min(80vw,70vh)]" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="text-center text-lg">{t('edu.ci_code')} <span className="font-mono text-3xl font-bold tracking-[0.3em]">{key.code}</span></p>
          <p className="text-sm text-gray-500">{t('edu.ci_big_hint', { n: rows.length })}</p>
        </div>
      )}
    </div>
  )
}
