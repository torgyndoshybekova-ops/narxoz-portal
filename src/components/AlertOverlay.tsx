'use client'

// Экран тревоги поверх всего портала: появляется у всех сразу (Realtime), звук и вибрация,
// памятка «что делать», кнопки «Я в безопасности» / «Нужна помощь». После отметки сворачивается в полосу сверху.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { ShieldCheck, LifeBuoy, ChevronDown, Phone, Loader2, VolumeX, Volume2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'
import { ALERT_EMOJI, ALERT_TIPS, EMERGENCY_NUMBERS, alertColor, playSiren, primeAlertAudio, sirenBlocked, startSiren, stopSiren, type CheckinStatus, type EmergencyAlert } from '@/lib/emergency'

const COLS = 'id, kind, message, place, drill, status, created_at, resolved_at, resolved_note, source, updated_at'

export default function AlertOverlay({ role }: { role: string }) {
  const { t } = useI18n()
  const [alert, setAlert] = useState<EmergencyAlert | null>(null)
  const [mine, setMine] = useState<CheckinStatus | null>(null)
  const [minimized, setMinimized] = useState(false)
  const [cleared, setCleared] = useState<EmergencyAlert | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [mounted, setMounted] = useState(false)
  // землетрясение: сирена играет, пока не нажмут «Выключить звук» (или «Я в безопасности»)
  const [loud, setLoud] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const shownFor = useRef<string | null>(null)
  const current = useRef<EmergencyAlert | null>(null)
  const isParent = role === 'parent'

  const load = useCallback(async () => {
    const sb = createClient()
    const { data } = await sb.from('emergency_alerts').select(COLS).eq('status', 'active').order('created_at', { ascending: false }).limit(1)
    const a = ((data || [])[0] as EmergencyAlert | undefined) ?? null
    // была тревога и закончилась — показываем «Отбой» на минуту
    const prev = current.current
    if (prev && (!a || a.id !== prev.id)) {
      const { data: r } = await sb.from('emergency_alerts').select(COLS).eq('id', prev.id).single()
      if (r && (r as EmergencyAlert).status === 'resolved') {
        setCleared(r as EmergencyAlert)
        setTimeout(() => setCleared(null), 60_000)
      }
    }
    current.current = a
    setAlert(a)
    if (a) {
      const { data: { user } } = await sb.auth.getUser()
      if (user) {
        const { data: c } = await sb.from('alert_checkins').select('status').eq('alert_id', a.id).eq('user_id', user.id).maybeSingle()
        setMine((c?.status as CheckinStatus | undefined) ?? null)
      }
    }
  }, [])

  useEffect(() => {
    primeAlertAudio()
    const id = requestAnimationFrame(() => {
      setMounted(true)
      void load()
    })
    const sb = createClient()
    const ch = sb.channel(`alerts-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_alerts' }, () => void load())
      .subscribe()
    // запасной вариант, если Realtime отвалился: раз в 30 секунд
    const iv = setInterval(() => void load(), 30_000)
    return () => {
      cancelAnimationFrame(id)
      clearInterval(iv)
      void sb.removeChannel(ch)
    }
  }, [load])

  useEffect(() => {
    // новая тревога или её обновление (сменили тип/указание) — снова развернуть и подать сигнал
    const key = alert ? `${alert.id}:${alert.updated_at ?? ''}` : null
    if (!alert || shownFor.current === key) return
    shownFor.current = key
    const quake = alert.kind === 'earthquake'
    const id = requestAnimationFrame(() => {
      setMinimized(false)
      setLoud(quake)
      // браузер не дал звук (на странице ещё ни разу не нажимали) — покажем кнопку «Включить сигнал»
      setBlocked(quake && sirenBlocked())
    })
    if (quake) startSiren(alert.drill ? 'medium' : 'high')
    else playSiren(alert.drill ? 2 : 4)
    return () => cancelAnimationFrame(id)
  }, [alert])

  // тревога закончилась или компонент ушёл со страницы — сирену выключаем
  useEffect(() => {
    if (!alert) stopSiren()
  }, [alert])
  useEffect(() => () => stopSiren(), [])

  function mute() {
    stopSiren()
    setLoud(false)
    setBlocked(false)
  }
  function unmute() {
    if (!alert) return
    startSiren(alert.drill ? 'medium' : 'high')
    setBlocked(sirenBlocked())
    setLoud(true)
  }

  async function checkin(status: CheckinStatus) {
    if (!alert) return
    setBusy(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return setBusy(false)
    const { error } = await sb.from('alert_checkins').upsert(
      { alert_id: alert.id, user_id: user.id, status, note: status === 'need_help' ? note.trim() || null : null },
      { onConflict: 'alert_id,user_id' },
    )
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setMine(status)
    setHelpOpen(false)
    if (status === 'safe') mute()
    if (status === 'safe') setMinimized(true)
  }

  if (!mounted) return null
  const kindLabel = (k: string) => t(`al.k_${k}` as Key)

  // «Отбой» — зелёная полоса сверху
  if (!alert && cleared) {
    return createPortal(
      <div className="al-clear no-print fixed inset-x-0 top-0 z-[10002] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white" style={{ background: '#16803D' }} role="status">
        ✅ {t('al.all_clear')}: {kindLabel(cleared.kind)}{cleared.resolved_note ? ` — ${cleared.resolved_note}` : ''}
        <button type="button" onClick={() => setCleared(null)} className="ml-2 rounded px-2 py-0.5 text-xs underline">OK</button>
      </div>,
      document.body,
    )
  }
  if (!alert) return null
  const color = alertColor(alert.drill)

  // свёрнуто — полоса сверху
  if (minimized) {
    return createPortal(
      <button type="button" onClick={() => setMinimized(false)}
        className="al-bar no-print fixed inset-x-0 top-0 z-[10002] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white" style={{ background: color }} role="alert">
        <span className="al-emoji !text-base" data-kind={alert.kind}>{ALERT_EMOJI[alert.kind]}</span> {alert.drill ? t('al.drill') : t('al.alarm')}: {kindLabel(alert.kind)}
        {mine === 'safe' && <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs">✅</span>}
        {loud && !blocked && (
          <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); mute() }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); mute() } }}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold" style={{ color }}>
            <VolumeX size={12} /> {t('al.mute')}
          </span>
        )}
        <span className="text-xs underline opacity-90">{t('al.open')}</span>
      </button>,
      document.body,
    )
  }

  return createPortal(
    <div className="al-screen no-print fixed inset-0 z-[10002] overflow-y-auto overflow-x-hidden text-white" data-kind={alert.kind} style={{ background: color }} role="alertdialog" aria-modal="true" aria-label={kindLabel(alert.kind)}>
      {/* «мигалка» и подсветка фона */}
      <div className="al-sweep" aria-hidden />
      <div className="al-vignette" aria-hidden />
      <div className="al-body relative mx-auto flex min-h-full w-full max-w-lg flex-col gap-4 px-5 py-6">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold tracking-wider">{alert.drill ? t('al.drill') : t('al.alarm')}</span>
          {loud && !blocked && (
            <button type="button" onClick={mute} className="al-rise inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold shadow-lg" style={{ color: color }}>
              <VolumeX size={16} /> {t('al.mute')}
            </button>
          )}
          {loud && blocked && (
            <button type="button" onClick={unmute} className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-sm font-bold">
              <Volume2 size={16} /> {t('al.unmute')}
            </button>
          )}
          {mine && (
            <button type="button" onClick={() => setMinimized(true)} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-medium hover:bg-white/25">
              <ChevronDown size={14} /> {t('al.minimize')}
            </button>
          )}
        </div>

        <div className="al-rise text-center">
          <div className="al-badge" aria-hidden>
            <i /><i /><i />
            <span className="al-emoji" data-kind={alert.kind}>{ALERT_EMOJI[alert.kind]}</span>
          </div>
          <h2 className="mt-2 font-display text-3xl font-bold leading-tight">{kindLabel(alert.kind)}</h2>
          {alert.source === 'auto' && <p className="mt-1 inline-flex rounded-full bg-black/20 px-3 py-1 text-xs font-semibold">🤖 {t('qk.auto_badge')} · USGS / EMSC</p>}
          {alert.place && <p className="mt-1 text-lg font-semibold opacity-95">📍 {alert.place}</p>}
          {alert.message && <p className="mt-2 rounded-xl bg-black/20 px-4 py-3 text-base font-medium">{alert.message}</p>}
        </div>

        <section className="al-rise rounded-2xl bg-black/20 p-4" style={{ animationDelay: '.12s' }}>
          <h3 className="mb-2 font-semibold">{t('al.what_to_do')}</h3>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-snug">
            {Array.from({ length: ALERT_TIPS[alert.kind] }, (_, i) => (
              <li key={i}>{t(`al.tip_${alert.kind}_${i + 1}` as Key)}</li>
            ))}
          </ol>
        </section>

        {isParent ? (
          <p className="rounded-xl bg-white/15 px-4 py-3 text-sm">{t('al.parent_note')}</p>
        ) : (
          <section className="al-rise space-y-2" style={{ animationDelay: '.22s' }}>
            {mine && <p className="text-center text-sm font-semibold">{mine === 'safe' ? t('al.marked_safe') : t('al.marked_help')}</p>}
            <button type="button" onClick={() => void checkin('safe')} disabled={busy}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-lg font-bold disabled:opacity-60" style={{ color: '#15803D' }}>
              {busy ? <Loader2 size={20} className="animate-spin" /> : <ShieldCheck size={22} />} {t('al.safe')}
            </button>
            {helpOpen ? (
              <div className="space-y-2 rounded-2xl bg-black/25 p-3">
                <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={t('al.help_note')} autoFocus
                  className="w-full rounded-xl border border-white/40 bg-white/10 px-3 py-2.5 text-base text-white outline-none placeholder:text-white/70" />
                <button type="button" onClick={() => void checkin('need_help')} disabled={busy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-black/40 font-bold disabled:opacity-60">
                  <LifeBuoy size={20} /> {t('al.help_send')}
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setHelpOpen(true)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-white/70 font-bold">
                <LifeBuoy size={20} /> {t('al.help')}
              </button>
            )}
          </section>
        )}

        <section className="al-rise rounded-2xl bg-black/15 p-3" style={{ animationDelay: '.32s' }}>
          <p className="mb-2 text-xs font-semibold opacity-90">{t('al.numbers')}</p>
          <div className="grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-3">
            {EMERGENCY_NUMBERS.map((x) => (
              <a key={x.n} href={`tel:${x.n}`} className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-2 hover:bg-white/20">
                <Phone size={14} /> <b>{x.n}</b> <span className="truncate text-xs opacity-90">{t(x.key)}</span>
              </a>
            ))}
          </div>
        </section>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs opacity-90">
          <span>{t('al.not_replace')}</span>
          <Link href="/alert" onClick={() => setMinimized(true)} className="font-semibold underline">{t('al.details')}</Link>
        </div>
      </div>
    </div>,
    document.body,
  )
}
