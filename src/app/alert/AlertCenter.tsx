'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Siren, ShieldAlert, Phone, Radio, CheckCircle2, LifeBuoy, HelpCircle, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notifyError } from '@/lib/notify'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { fmtAlmaty, surface } from '@/lib/health'
import type { Key } from '@/lib/i18n/dict'
import { ALERT_EMOJI, ALERT_KINDS, ALERT_TIPS, EMERGENCY_NUMBERS, alertColor, type AlertKind, type CheckinStatus, type EmergencyAlert } from '@/lib/emergency'

type Summary = {
  total: number; safe: number; need_help: number; silent: number
  help: { id: string; name: string | null; role: string; group: string | null; note: string | null; at: string }[]
  groups: { group: string; total: number; safe: number; help: number }[]
  staff: { total: number; safe: number }
}
type GroupRow = { id: string; full_name: string | null; status: CheckinStatus | null; note: string | null; updated_at: string | null; grp: string }

export default function AlertCenter({ role, active, history, myStatus, canRaise, canSummary, isCurator }: {
  role: string; active: EmergencyAlert | null; history: EmergencyAlert[]; myStatus: CheckinStatus | null
  canRaise: boolean; canSummary: boolean; isCurator: boolean
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [kind, setKind] = useState<AlertKind>('fire')
  const [place, setPlace] = useState('')
  const [message, setMessage] = useState('')
  const [drill, setDrill] = useState(false)
  const [busy, setBusy] = useState(false)
  const [resolveNote, setResolveNote] = useState('')
  const [upd, setUpd] = useState<{ kind: AlertKind; place: string; message: string } | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [group, setGroup] = useState<GroupRow[] | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const kindLabel = (k: string) => t(`al.k_${k}` as Key)

  // сводка и группа куратора — каждые 5 секунд, пока идёт тревога
  const poll = useCallback(async () => {
    if (!active) return
    const sb = createClient()
    if (canSummary) {
      const { data } = await sb.rpc('alert_summary', { p_id: active.id })
      if (data) setSummary(data as Summary)
    }
    if (isCurator) {
      const { data } = await sb.rpc('alert_my_group', { p_id: active.id })
      setGroup((data || []) as GroupRow[])
    }
    setNow(Date.now())
  }, [active, canSummary, isCurator])
  useEffect(() => {
    if (!active) return
    const id = requestAnimationFrame(() => void poll())
    const iv = setInterval(() => void poll(), 5000)
    return () => {
      cancelAnimationFrame(id)
      clearInterval(iv)
    }
  }, [active, poll])
  // новая тревога или отбой — перерисовать страницу
  useEffect(() => {
    const sb = createClient()
    const ch = sb.channel('alert-center').on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_alerts' }, () => router.refresh()).subscribe()
    return () => void sb.removeChannel(ch)
  }, [router])

  async function start() {
    const q = t(drill ? 'al.start_q_drill' : 'al.start_q', { kind: kindLabel(kind) })
    if (!confirm(q)) return
    setBusy(true)
    const { error } = await createClient().rpc('alert_start', { p_kind: kind, p_message: message.trim() || null, p_place: place.trim() || null, p_drill: drill })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setMessage('')
    setPlace('')
    router.refresh()
  }
  async function resolve() {
    if (!active || !confirm(t('al.resolve_q'))) return
    setBusy(true)
    const { error } = await createClient().rpc('alert_resolve', { p_id: active.id, p_note: resolveNote.trim() || null })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setResolveNote('')
    router.refresh()
  }
  async function update() {
    if (!active || !upd) return
    setBusy(true)
    const { error } = await createClient().rpc('alert_update', { p_id: active.id, p_kind: upd.kind, p_message: upd.message.trim() || null, p_place: upd.place.trim() || null })
    setBusy(false)
    if (error) return notifyError(dbMsg(error.message, t))
    setUpd(null)
    router.refresh()
  }
  const mins = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#DC2626' }}>
          <ShieldAlert size={22} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('al.title')}</h1>
          <p className="text-sm text-gray-500">{t('al.sub')}</p>
        </div>
      </div>

      {/* текущая тревога */}
      {active ? (
        <section className="space-y-4 rounded-2xl border-2 p-5" style={{ borderColor: alertColor(active.drill), background: 'var(--color-surface)' }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider" style={{ color: alertColor(active.drill) }}>
                {active.drill ? t('al.drill') : t('al.alarm')} · {t('al.ago', { m: mins(active.created_at) })}
                {active.source === 'auto' && <span className="ml-1.5 rounded-full bg-black/10 px-2 py-0.5 font-semibold tracking-normal">🤖 {t('qk.auto_badge')}</span>}
              </p>
              <h2 className="mt-1 text-xl font-bold">{ALERT_EMOJI[active.kind]} {kindLabel(active.kind)}</h2>
              {active.place && <p className="text-sm">📍 {active.place}</p>}
              {active.message && <p className="mt-1 text-sm">{active.message}</p>}
            </div>
            {role !== 'parent' && (
              <span className="rounded-full px-3 py-1 text-xs font-semibold" style={myStatus === 'safe' ? { background: 'rgba(22,128,61,.12)', color: '#15803D' } : myStatus === 'need_help' ? { background: 'rgba(220,38,38,.12)', color: '#B91C1C' } : { background: 'var(--color-bg)' }}>
                {t('al.my_status')}: {myStatus === 'safe' ? t('al.s_safe') : myStatus === 'need_help' ? t('al.s_help') : '—'}
              </span>
            )}
          </div>

          {canSummary && summary && (
            <div className="space-y-3">
              <p className="inline-flex items-center gap-1.5 text-xs text-gray-500"><Radio size={13} className="text-green-600" /> {t('al.s_live')}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: t('al.s_safe'), n: summary.safe, color: '#15803D', Icon: CheckCircle2 },
                  { label: t('al.s_help'), n: summary.need_help, color: '#B91C1C', Icon: LifeBuoy },
                  { label: t('al.s_silent'), n: summary.silent, color: '#B45309', Icon: HelpCircle },
                  { label: t('al.s_total'), n: summary.total, color: 'inherit', Icon: ShieldAlert },
                ].map(({ label, n, color, Icon }) => (
                  <div key={label} className="rounded-xl border p-3" style={surface}>
                    <p className="flex items-center gap-1 text-xs text-gray-500"><Icon size={13} /> {label}</p>
                    <p className="text-2xl font-bold" style={{ color }}>{n}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-500">{t('al.s_staff', { safe: summary.staff.safe, total: summary.staff.total })}</p>
              {summary.help.length > 0 && (
                <div className="rounded-xl border-2 p-3" style={{ borderColor: '#DC2626' }}>
                  <p className="mb-2 text-sm font-semibold text-red-600">🆘 {t('al.s_help_list')}</p>
                  <ul className="space-y-1.5 text-sm">
                    {summary.help.map((h) => (
                      <li key={h.id} className="flex flex-wrap justify-between gap-2">
                        <span><b>{h.name || '—'}</b>{h.group ? ` · ${h.group}` : ''}{h.note ? ` — ${h.note}` : ''}</span>
                        <span className="text-xs text-gray-500">{t('al.ago', { m: mins(h.at) })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {summary.groups.length > 0 && (
                <div>
                  <p className="mb-1.5 text-sm font-medium">{t('al.s_groups')}</p>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {summary.groups.map((g) => (
                      <li key={g.group} className="rounded-lg border px-3 py-2 text-sm" style={surface}>
                        <div className="flex justify-between"><span className="font-medium">{g.group}</span><span>{g.safe}/{g.total}{g.help ? ` · 🆘${g.help}` : ''}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                          <div className="h-full rounded-full" style={{ width: `${g.total ? (g.safe / g.total) * 100 : 0}%`, background: '#16803D' }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {isCurator && group && (
            <div>
              <p className="mb-1.5 text-sm font-medium">{t('al.my_group')}{group[0] ? ` · ${group[0].grp}` : ''}</p>
              <ul className="divide-y rounded-xl border text-sm" style={surface}>
                {group.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 truncate">{s.full_name}{s.note ? ` — ${s.note}` : ''}</span>
                    <span className="shrink-0 text-xs font-semibold" style={{ color: s.status === 'safe' ? '#15803D' : s.status === 'need_help' ? '#B91C1C' : '#B45309' }}>
                      {s.status === 'safe' ? `✅ ${t('al.s_safe')}` : s.status === 'need_help' ? `🆘 ${t('al.s_help')}` : `… ${t('al.s_silent')}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canRaise && (upd ? (
            <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-sm font-medium">{t('al.update_title')}</p>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {ALERT_KINDS.map((k) => (
                  <button key={k} type="button" onClick={() => setUpd({ ...upd, kind: k })} aria-pressed={upd.kind === k} title={kindLabel(k)}
                    className="rounded-lg border py-2 text-xl" style={{ borderColor: upd.kind === k ? '#DC2626' : 'var(--color-border)', background: upd.kind === k ? 'rgba(220,38,38,.08)' : 'transparent' }}>
                    {ALERT_EMOJI[k]}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={upd.place} onChange={(e) => setUpd({ ...upd, place: e.target.value.slice(0, 100) })} placeholder={t('al.place_ph')} className={inputClass} style={inputStyle} />
                <input value={upd.message} onChange={(e) => setUpd({ ...upd, message: e.target.value.slice(0, 500) })} placeholder={t('al.message_ph')} className={inputClass} style={inputStyle} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={update} disabled={busy} className="rounded-md px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" style={{ background: '#DC2626' }}>🔔 {t('al.update_send')}</button>
                <button type="button" onClick={() => setUpd(null)} className="rounded-md border px-4 py-2.5 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('al.cancel')}</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row" style={{ borderColor: 'var(--color-border)' }}>
              <button type="button" onClick={() => setUpd({ kind: active.kind, place: active.place ?? '', message: active.message ?? '' })} className="shrink-0 rounded-md border px-4 py-2.5 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>
                ✏️ {t('al.update')}
              </button>
              <input value={resolveNote} onChange={(e) => setResolveNote(e.target.value.slice(0, 300))} placeholder={t('al.resolve_note')} className={inputClass} style={inputStyle} />
              <button type="button" onClick={resolve} disabled={busy} className="shrink-0 rounded-md px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" style={{ background: '#16803D' }}>
                ✅ {t('al.resolve')}
              </button>
            </div>
          ))}
        </section>
      ) : (
        <div className="rounded-xl border p-5 text-center text-sm text-gray-500" style={surface}>🛡️ {t('al.none')}</div>
      )}

      {/* запуск тревоги — только когда другой нет (идущую можно обновить выше) */}
      {canRaise && !active && (
        <section className="space-y-4 rounded-2xl border p-5" style={surface}>
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Siren size={18} className="text-red-600" /> {t('al.start_title')}</h2>
            <p className="mt-1 text-xs text-gray-500">{t('al.start_hint')}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ALERT_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                className="rounded-xl border px-3 py-3 text-left text-sm font-medium"
                style={{ borderColor: kind === k ? '#DC2626' : 'var(--color-border)', background: kind === k ? 'rgba(220,38,38,.08)' : 'transparent' }}>
                <span className="text-xl">{ALERT_EMOJI[k]}</span> <span className="block leading-tight">{kindLabel(k)}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {t('al.place')}
              <input value={place} onChange={(e) => setPlace(e.target.value.slice(0, 100))} placeholder={t('al.place_ph')} className={`${inputClass} mt-1.5`} style={inputStyle} />
            </label>
            <label className="block text-sm font-medium">
              {t('al.message')}
              <input value={message} onChange={(e) => setMessage(e.target.value.slice(0, 500))} placeholder={t('al.message_ph')} className={`${inputClass} mt-1.5`} style={inputStyle} />
            </label>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm" style={{ borderColor: drill ? '#D97706' : 'var(--color-border)', background: drill ? 'rgba(217,119,6,.08)' : 'transparent' }}>
            <span className="font-medium">🧪 {t('al.is_drill')}</span>
            <input type="checkbox" checked={drill} onChange={(e) => setDrill(e.target.checked)} className="h-5 w-5 accent-amber-600" />
          </label>
          <button type="button" onClick={start} disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-4 text-lg font-bold text-white disabled:opacity-60" style={{ background: drill ? '#D97706' : '#DC2626' }}>
            {busy ? <Loader2 size={22} className="animate-spin" /> : <Siren size={22} />} {t('al.start')}
          </button>
        </section>
      )}

      {/* памятки для всех */}
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-gray-500">{t('al.guides')}</h2>
        {ALERT_KINDS.map((k) => (
          <details key={k} className="rounded-xl border px-4 py-3" style={surface} open={active?.kind === k}>
            <summary className="cursor-pointer font-medium">{ALERT_EMOJI[k]} {kindLabel(k)}</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-600 dark:text-gray-300">
              {Array.from({ length: ALERT_TIPS[k] }, (_, i) => <li key={i}>{t(`al.tip_${k}_${i + 1}` as Key)}</li>)}
            </ol>
          </details>
        ))}
        <div className="rounded-xl border p-3" style={surface}>
          <p className="mb-2 text-xs font-semibold text-gray-500">{t('al.numbers')}</p>
          <div className="grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-5">
            {EMERGENCY_NUMBERS.map((x) => (
              <a key={x.n} href={`tel:${x.n}`} className="flex items-center gap-1.5 rounded-lg border px-2.5 py-2 hover:bg-black/5" style={{ borderColor: 'var(--color-border)' }}>
                <Phone size={14} /> <b>{x.n}</b> <span className="truncate text-xs text-gray-500">{t(x.key)}</span>
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs text-gray-500">{t('al.not_replace')}</p>
        </div>
      </section>

      {history.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-gray-500">{t('al.history')}</h2>
          <ul className="divide-y rounded-xl border" style={surface}>
            {history.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate">{ALERT_EMOJI[a.kind]} {kindLabel(a.kind)}{a.drill ? ' · 🧪' : ''}{a.place ? ` · ${a.place}` : ''}</span>
                <span className="shrink-0 text-xs text-gray-500">{fmtAlmaty(a.created_at)}{a.resolved_at ? ` · ${t('al.resolved_at', { t: fmtAlmaty(a.resolved_at) })}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
