'use client'

// Вкладка «Звонки» в сообщениях: история входящих, исходящих и пропущенных звонков (как в WhatsApp).
// Строки берутся из таблицы calls — база отдаёт только звонки, где ты участник.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Phone, Video, PhoneIncoming, PhoneOutgoing, PhoneMissed } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM, fmtHM } from '@/lib/i18n/units'
import Avatar from '@/components/Avatar'
import { useCall } from './CallProvider'

type Row = {
  id: string
  caller_id: string
  callee_id: string
  video: boolean
  status: string
  created_at: string
  answered_at: string | null
  ended_at: string | null
}
type Person = { name: string; role?: string | null; avatar_url?: string | null }
export type CallLogItem = Row & { peer: string; out: boolean; missed: boolean }

const dur = (a: string, b: string) => {
  const s = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 1000))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}

// загрузка истории (общая для вкладки и счётчика пропущенных на кнопке)
export async function loadCalls(me: string) {
  const supabase = createClient()
  const { data } = await supabase
    .from('calls')
    .select('id, caller_id, callee_id, video, status, created_at, answered_at, ended_at')
    .order('created_at', { ascending: false })
    .limit(100)
  const rows = ((data ?? []) as Row[]).map((r) => {
    const out = r.caller_id === me
    const talked = !!r.answered_at
    return { ...r, peer: out ? r.callee_id : r.caller_id, out, missed: !out && !talked && r.status !== 'declined' }
  })
  const ids = [...new Set(rows.map((r) => r.peer))]
  const people: Record<string, Person> = {}
  if (ids.length) {
    const { data: ps } = await supabase.from('profiles').select('id, full_name, email, role, avatar_url').in('id', ids)
    for (const p of ps ?? []) people[p.id as string] = { name: (p.full_name as string) || (p.email as string) || '…', role: p.role as string, avatar_url: p.avatar_url as string | null }
  }
  return { rows, people }
}

export default function CallLog({ me, onLoaded }: { me: string; onLoaded?: (missed: number) => void }) {
  const { t } = useI18n()
  const { startCall, busy } = useCall()
  const [rows, setRows] = useState<CallLogItem[] | null>(null)
  const [people, setPeople] = useState<Record<string, Person>>({})

  useEffect(() => {
    let alive = true
    const load = () =>
      void loadCalls(me).then((r) => {
        if (!alive) return
        setRows(r.rows)
        setPeople(r.people)
        onLoaded?.(r.rows.filter((x) => x.missed && Date.now() - Date.parse(x.created_at) < 7 * 864e5).length)
      })
    load()
    // звонок закончился — обновляем историю
    window.addEventListener('calls-changed', load)
    return () => {
      alive = false
      window.removeEventListener('calls-changed', load)
    }
  }, [me, onLoaded])

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const when = (iso: string) =>
    new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }) === today ? fmtHM(iso) : `${fmtDM(iso)}, ${fmtHM(iso)}`

  if (!rows) return <div className="px-4 py-12 text-center text-sm text-gray-400">…</div>
  if (!rows.length)
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-gray-500">
        <Phone size={28} className="text-gray-300" />
        {t('call.none')}
      </div>
    )

  return (
    <>
      {rows.map((r, i) => {
        const p = people[r.peer] ?? { name: '…' }
        const Icon = r.missed ? PhoneMissed : r.out ? PhoneOutgoing : PhoneIncoming
        const label = r.missed
          ? t('call.missed')
          : r.out
            ? r.answered_at
              ? t('call.out')
              : `${t('call.out')} · ${t('call.no_answer').toLowerCase()}`
            : r.status === 'declined'
              ? t('call.rejected')
              : t('call.in')
        const len = r.answered_at && r.ended_at ? dur(r.answered_at, r.ended_at) : null
        return (
          <div key={r.id} className="flex items-center gap-3 px-3.5 py-3 sm:px-4" style={{ borderTop: i ? '1px solid var(--color-border)' : 'none' }}>
            <Link href={`/messages/dm/${r.peer}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={p.name} role={p.role || undefined} avatarUrl={p.avatar_url} size={50} userId={r.peer} />
              <div className="min-w-0 flex-1">
                <p className={`truncate font-semibold ${r.missed ? 'text-red-600' : ''}`}>{p.name}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-gray-500">
                  <Icon size={14} className={`shrink-0 ${r.missed ? 'text-red-600' : r.out ? 'text-emerald-600' : 'text-sky-600'}`} />
                  <span className="truncate">
                    {label}
                    {len ? ` · ${len}` : ''}
                  </span>
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-gray-400">{when(r.created_at)}</span>
            </Link>
            <button
              type="button"
              onClick={() => startCall({ id: r.peer, name: p.name, role: p.role }, r.video)}
              disabled={busy}
              className="shrink-0 rounded-full p-2.5 transition-colors hover:bg-black/5 disabled:opacity-40"
              style={{ color: 'var(--color-primary)' }}
              title={t('call.back')}
              aria-label={`${t('call.back')}: ${p.name}`}
            >
              {r.video ? <Video size={20} /> : <Phone size={20} />}
            </button>
          </div>
        )
      })}
    </>
  )
}
