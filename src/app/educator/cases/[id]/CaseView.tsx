'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, MessageSquare, Users, PhoneCall, Brain, ListChecks, StickyNote, CheckCircle2, RotateCcw, Trash2, CalendarCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtDM } from '@/lib/i18n/units'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle } from '@/components/adminStyles'

export type CaseFull = {
  id: string; student_id: string; reason: string; status: 'open' | 'closed'; result: string | null; created_at: string; closed_at: string | null
  student: string; avatar: string | null; group: string | null; opener: string | null; events: number
}
export type ActionRow = { id: string; kind: string; note: string; date: string; author: string | null; mine: boolean }
export type Person = { id: string; name: string; kind: 'student' | 'parent' | 'curator' }

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const KINDS: { k: string; icon: typeof Users; color: string }[] = [
  { k: 'talk', icon: MessageSquare, color: '#2563eb' },
  { k: 'parents', icon: PhoneCall, color: '#d97706' },
  { k: 'psychologist', icon: Brain, color: '#7c3aed' },
  { k: 'plan', icon: ListChecks, color: '#16a34a' },
  { k: 'note', icon: StickyNote, color: '#64748b' },
]
const kindOf = (k: string) => KINDS.find((x) => x.k === k) ?? KINDS[4]
const d12 = (d: string) => fmtDM(d + 'T12:00:00+05:00')

export default function CaseView({ data, actions, people, canDelete }: { data: CaseFull; actions: ActionRow[]; people: Person[]; canDelete: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [kind, setKind] = useState('talk')
  const [note, setNote] = useState('')
  const [date, setDate] = useState('')
  const [result, setResult] = useState(data.result ?? '')
  const [closing, setClosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const open = data.status === 'open'

  async function addAction() {
    setErr('')
    if (!note.trim()) return setErr(t('edu.cv_note_empty'))
    setBusy(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const row: Record<string, unknown> = { case_id: data.id, kind, note: note.trim().slice(0, 2000), author_id: user?.id }
    if (date) row.action_date = date
    const { error } = await supabase.from('support_actions').insert(row)
    setBusy(false)
    if (error) return setErr(dbMsg(error.message, t))
    setNote('')
    setDate('')
    router.refresh()
  }

  async function setStatus(status: 'open' | 'closed') {
    setErr('')
    if (status === 'closed' && !result.trim()) return setErr(t('edu.cv_result_empty'))
    setBusy(true)
    const supabase = createClient()
    const { error } = await supabase.from('support_cases').update({ status, result: status === 'closed' ? result.trim().slice(0, 1000) : data.result }).eq('id', data.id)
    setBusy(false)
    if (error) return setErr(/support_cases_one_open|23505/.test(error.message + error.code) ? t('edu.cs_dup') : dbMsg(error.message, t))
    setClosing(false)
    router.refresh()
  }

  async function removeAction(id: string) {
    const supabase = createClient()
    const { error } = await supabase.from('support_actions').delete().eq('id', id)
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  async function removeCase() {
    if (!confirmDel) return setConfirmDel(true)
    const supabase = createClient()
    const { error } = await supabase.from('support_cases').delete().eq('id', data.id)
    if (error) return setErr(dbMsg(error.message, t))
    router.push('/educator/cases')
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-8">
      <Link href="/educator/cases" className="inline-flex items-center gap-1 text-sm text-gray-500"><ArrowLeft size={15} /> {t('edu.cv_back')}</Link>

      <section className="ai-in rounded-2xl border p-5" style={surface}>
        <div className="flex items-center gap-4">
          <Avatar name={data.student} role="student" size={56} avatarUrl={data.avatar} userId={data.student_id} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-bold sm:text-2xl">{data.student}</h1>
            <p className="text-sm text-gray-500">{data.group || '—'} · {t('edu.cs_opened', { d: fmtDM(data.created_at) })}{data.opener ? ` · ${data.opener}` : ''}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${open ? 'ai-warn ai-tone' : 'ai-ok ai-tone'}`}>{open ? t('edu.cv_open') : t('edu.cv_closed')}</span>
        </div>
        <div className="mt-4 rounded-xl border px-3 py-2.5 text-sm" style={{ borderColor: 'var(--color-border)' }}>
          <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('edu.cv_reason')}</p>
          <p className="whitespace-pre-wrap">{data.reason}</p>
        </div>
        {!open && data.result && (
          <div className="ai-ok ai-tone mt-2 rounded-xl border px-3 py-2.5 text-sm">
            <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide">{t('edu.cv_result')}{data.closed_at ? ` · ${fmtDM(data.closed_at)}` : ''}</p>
            <p className="whitespace-pre-wrap">{data.result}</p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--color-border)' }}><CalendarCheck size={13} /> {t('edu.cv_events', { n: data.events })}</span>
          {people.map((p) => (
            <Link key={p.id} href={`/messages/dm/${p.id}`} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: 'var(--color-border)' }}>
              <MessageSquare size={13} /> {t(`edu.cv_write_${p.kind}` as Key)}: {p.name}
            </Link>
          ))}
        </div>
      </section>

      {open && (
        <section className="ai-in space-y-3 rounded-2xl border p-4" style={surface}>
          <h2 className="font-semibold">{t('edu.cv_add')}</h2>
          <div className="flex flex-wrap gap-2">
            {KINDS.map(({ k, icon: Icon, color }) => (
              <button key={k} onClick={() => setKind(k)} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
                style={kind === k ? { borderColor: color, background: `color-mix(in srgb, ${color} 14%, transparent)`, color } : { borderColor: 'var(--color-border)' }}>
                <Icon size={14} /> {t(`edu.k_${k}` as Key)}
              </button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder={t(`edu.ph_${kind}` as Key)} className={inputClass} style={inputStyle} />
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={date} max={new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' })} onChange={(e) => setDate(e.target.value)} className="rounded-md border px-2.5 py-2 text-sm" style={inputStyle} aria-label={t('edu.cv_date')} />
            <span className="text-xs text-gray-400">{t('edu.cv_date_hint')}</span>
            <button disabled={busy} onClick={addAction} className="ml-auto rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: RED }}>{t('edu.save')}</button>
          </div>
        </section>
      )}

      {err && <p className="ai-bad ai-tone rounded-lg border px-3 py-2 text-sm">{err}</p>}

      {/* хронология */}
      <section className="space-y-2">
        <h2 className="font-semibold">{t('edu.cv_timeline', { n: actions.length })}</h2>
        <div className="relative space-y-3 border-l-2 pl-5" style={{ borderColor: 'var(--color-border)' }}>
          {actions.map((a, i) => {
            const k = kindOf(a.kind)
            return (
              <div key={a.id} className="ai-in relative rounded-xl border p-3" style={{ ...surface, animationDelay: `${i * 0.04}s` }}>
                <span className="absolute -left-[31px] top-3 flex h-5 w-5 items-center justify-center rounded-full text-white" style={{ background: k.color }}><k.icon size={11} /></span>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <span className="font-semibold" style={{ color: k.color }}>{t(`edu.k_${k.k}` as Key)}</span>
                  <span>· {d12(a.date)}</span>
                  {a.author && <span className="truncate">· {a.author}</span>}
                  {(a.mine || canDelete) && <button onClick={() => removeAction(a.id)} aria-label={t('edu.remove')} className="ml-auto opacity-40 hover:opacity-100"><Trash2 size={13} /></button>}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm">{a.note}</p>
              </div>
            )
          })}
          {actions.length === 0 && <p className="text-sm text-gray-400">{t('edu.cv_no_actions')}</p>}
        </div>
      </section>

      {/* закрытие */}
      <section className="flex flex-wrap items-start gap-2">
        {open && !closing && (
          <button onClick={() => setClosing(true)} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium" style={surface}><CheckCircle2 size={16} style={{ color: '#16a34a' }} /> {t('edu.cv_close')}</button>
        )}
        {open && closing && (
          <div className="ai-in w-full space-y-2 rounded-2xl border p-4" style={surface}>
            <textarea value={result} onChange={(e) => setResult(e.target.value)} rows={2} maxLength={1000} placeholder={t('edu.cv_result_ph')} className={inputClass} style={inputStyle} />
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => setStatus('closed')} className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: '#16a34a' }}>{t('edu.cv_close_btn')}</button>
              <button onClick={() => setClosing(false)} className="rounded-md border px-4 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>{t('edu.cancel')}</button>
            </div>
          </div>
        )}
        {!open && (
          <button disabled={busy} onClick={() => setStatus('open')} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium" style={surface}><RotateCcw size={15} /> {t('edu.cv_reopen')}</button>
        )}
        {canDelete && (
          <button onClick={removeCase} className="ml-auto inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm text-gray-500" style={surface}><Trash2 size={15} /> {confirmDel ? t('edu.cv_delete_sure') : t('edu.cv_delete')}</button>
        )}
      </section>
    </div>
  )
}
