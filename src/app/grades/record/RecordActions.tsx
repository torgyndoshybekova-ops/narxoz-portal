'use client'

// Действия на странице «Зачётка и долги»: направление на пересдачу, результат, отмена, отработка, печать.
// Все проверки прав — в базе (retake_issue / retake_result / retake_cancel / attendance_makeup).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Printer, Send, Check, X, Undo2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { notify, notifyError } from '@/lib/notify'
import { Modal } from '@/components/chat/ChatExtras'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { almatyNowInput } from '@/lib/dates'

const btn = 'inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-3 text-xs font-medium disabled:opacity-50'

function useRpc() {
  const router = useRouter()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  async function run(fn: string, args: Record<string, unknown>, ok?: string) {
    setBusy(true)
    const { error } = await createClient().rpc(fn, args)
    setBusy(false)
    if (error) {
      notifyError(dbMsg(error.message, t))
      return false
    }
    if (ok) notify(ok)
    router.refresh()
    return true
  }
  return { busy, run }
}

export function PrintButton() {
  const { t } = useI18n()
  return (
    <button type="button" onClick={() => window.print()} className={`${btn} print:hidden`} style={{ borderColor: 'var(--color-border)' }}>
      <Printer size={14} /> {t('rc.print')}
    </button>
  )
}

export type Examiner = { id: string; name: string }

export function IssueRetake({ studentId, studentName, subjectId, subjectName, year, sem, examiners }: {
  studentId: string; studentName: string; subjectId: string; subjectName: string; year: number; sem: number; examiners: Examiner[]
}) {
  const { t } = useI18n()
  const { busy, run } = useRpc()
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState('')
  const [room, setRoom] = useState('')
  const [examiner, setExaminer] = useState('')
  const [note, setNote] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    // время вводится по Алматы (UTC+5); прошедшее время не принимаем (база тоже проверяет)
    if (at && at < almatyNowInput()) return notifyError(t('hl.pi_past'))
    const ok = await run('retake_issue', {
      p_student: studentId, p_subject: subjectId, p_year: year, p_sem: sem,
      p_at: at ? `${at}:00+05:00` : null, p_room: room || null, p_examiner: examiner || null, p_note: note || null,
    }, t('rc.assigned'))
    if (ok) setOpen(false)
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${btn} print:hidden`} style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}>
        <Send size={13} /> {t('rc.issue')}
      </button>
      {open && (
        <Modal title={t('rc.issue_title')} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-3 p-4">
            <p className="text-sm"><b>{studentName}</b> · {subjectName}</p>
            <label className="block text-xs text-gray-500">{t('rc.when')}
              <input type="datetime-local" value={at} min={almatyNowInput()} onChange={(e) => setAt(e.target.value)} className={`${inputClass} mt-1`} style={inputStyle} />
            </label>
            <label className="block text-xs text-gray-500">{t('rc.room')}
              <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={50} className={`${inputClass} mt-1`} style={inputStyle} />
            </label>
            <label className="block text-xs text-gray-500">{t('rc.examiner')}
              <select value={examiner} onChange={(e) => setExaminer(e.target.value)} className={`${inputClass} mt-1`} style={inputStyle}>
                <option value="">{t('rc.examiner_auto')}</option>
                {examiners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="block text-xs text-gray-500">{t('rc.note')}
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={`${inputClass} mt-1`} style={inputStyle} />
            </label>
            <p className="text-xs text-gray-500">{t('rc.issue_hint')}</p>
            <button disabled={busy} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-white disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
              {busy && <Loader2 size={15} className="animate-spin" />} {t('rc.issue')}
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}

export function RetakeResult({ id, passMin }: { id: string; passMin: number }) {
  const { t } = useI18n()
  const { busy, run } = useRpc()
  const [v, setV] = useState('')
  const n = Number(v)
  const valid = v !== '' && Number.isInteger(n) && n >= 0 && n <= 100
  return (
    <form
      className="flex flex-wrap items-center gap-1.5 print:hidden"
      onSubmit={(e) => { e.preventDefault(); if (valid) void run('retake_result', { p_id: id, p_value: n }, t('fb.saved')) }}
    >
      <input
        value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric"
        placeholder={t('rc.result')} aria-label={t('rc.result')} title={t('rc.result_hint', { n: passMin })}
        className="w-20 rounded-md border px-2 py-1.5 text-center text-sm" style={{ borderColor: 'var(--color-border)' }}
      />
      <button disabled={!valid || busy} className={btn} style={{ borderColor: 'var(--color-border)' }}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} {t('rc.save_result')}
      </button>
    </form>
  )
}

export function CancelRetake({ id }: { id: string }) {
  const { t } = useI18n()
  const { busy, run } = useRpc()
  return (
    <button
      type="button" disabled={busy}
      onClick={() => { if (window.confirm(t('rc.cancel_q'))) void run('retake_cancel', { p_id: id }) }}
      className={`${btn} text-gray-500 print:hidden`} style={{ borderColor: 'var(--color-border)' }}
    >
      <X size={13} /> {t('rc.cancel')}
    </button>
  )
}

export function MakeupButton({ id, done }: { id: string; done: boolean }) {
  const { t } = useI18n()
  const { busy, run } = useRpc()
  const [note, setNote] = useState('')
  if (done) {
    return (
      <button type="button" disabled={busy} onClick={() => void run('attendance_makeup', { p_id: id, p_done: false })}
        className={`${btn} text-gray-500 print:hidden`} style={{ borderColor: 'var(--color-border)' }}>
        <Undo2 size={13} /> {t('rc.undo')}
      </button>
    )
  }
  return (
    <form className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto print:hidden"
      onSubmit={(e) => { e.preventDefault(); void run('attendance_makeup', { p_id: id, p_done: true, p_note: note || null }, t('rc.made_up')) }}>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('rc.note_ph')}
        className="min-w-0 flex-1 rounded-md border px-2 py-1.5 text-xs sm:w-48" style={{ borderColor: 'var(--color-border)' }} />
      <button disabled={busy} className={btn} style={{ borderColor: '#16803D', color: '#15803D' }}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} {t('rc.mark')}
      </button>
    </form>
  )
}
