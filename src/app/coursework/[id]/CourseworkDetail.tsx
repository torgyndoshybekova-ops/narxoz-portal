'use client'
import { docFileType } from '@/lib/chatFiles'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Upload, FileDown, Trash2, Plus, CalendarDays, Send, Award } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { fmtDM } from '@/lib/i18n/units'
import { CW_STATUS, fmtSize, type CourseWork, type CwFile, type CwRole, type CwStage } from '@/lib/coursework'
import { StatusChip } from '../CourseworkList'
import DateField from '@/components/DateField'
import { almatyToday } from '@/lib/dates'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const field = 'w-full rounded-lg border px-3 py-2 text-sm'
const btn = 'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-60'
const ALLOWED = /\.(pdf|docx?|pptx?|zip)$/i

export default function CourseworkDetail({ me, role, work, stages, files }: { me: string; role: CwRole; work: CourseWork; stages: CwStage[]; files: CwFile[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, setTitle] = useState(work.title)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState(work.supervisor_note ?? '')
  const [grade, setGrade] = useState(work.grade == null ? '' : String(work.grade))
  const [date, setDate] = useState(work.defense_date ?? '')
  const [newStage, setNewStage] = useState({ title: '', due: '' })
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const sup = role === 'supervisor' || role === 'staff'
  const isStudent = role === 'student'
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }))
  const doneN = stages.filter((s) => s.done).length
  const pct = stages.length ? Math.round((doneN / stages.length) * 100) : 0

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setErr('')
    setBusy(true)
    const { error } = await fn()
    setBusy(false)
    if (error) { setErr(dbMsg(error.message, t)); return false }
    router.refresh()
    return true
  }
  const upd = (patch: Partial<CourseWork>) => run(() => createClient().from('course_works').update(patch).eq('id', work.id))

  async function upload(f: File | undefined) {
    if (!f) return
    setErr('')
    if (!ALLOWED.test(f.name)) return setErr(t('cw.file_type'))
    if (f.size > 20 * 1024 * 1024) return setErr(t('cw.file_big'))
    setBusy(true)
    const supabase = createClient()
    const safe = f.name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-120)
    const path = `${work.id}/${crypto.randomUUID().slice(0, 8)}-${safe}`
    const up = await supabase.storage.from('coursework').upload(path, f, { contentType: docFileType(f.name)?.mime || f.type || undefined })
    if (up.error) { setBusy(false); return setErr(dbMsg(up.error.message, t)) }
    const { error } = await supabase.from('course_work_files').insert({ work_id: work.id, path, name: f.name.slice(0, 200), size: f.size, uploaded_by: me })
    setBusy(false)
    if (error) { await supabase.storage.from('coursework').remove([path]); return setErr(dbMsg(error.message, t)) }
    router.refresh()
  }
  async function download(f: CwFile) {
    const { data, error } = await createClient().storage.from('coursework').createSignedUrl(f.path, 120, { download: f.name })
    if (error || !data) return setErr(t('cw.file_err'))
    window.location.assign(data.signedUrl)
  }
  async function removeFile(f: CwFile) {
    const supabase = createClient()
    await run(() => supabase.from('course_work_files').delete().eq('id', f.id))
    await supabase.storage.from('coursework').remove([f.path])
    setConfirmDel(null)
  }
  async function deleteWork() {
    if (await run(() => createClient().from('course_works').delete().eq('id', work.id))) router.push('/coursework')
  }

  const steps = ['proposed', 'approved', 'submitted', 'defended'] as const
  const cur = CW_STATUS[work.status].step

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-8">
      <Link href="/coursework" className="inline-flex items-center gap-1 text-sm text-gray-500"><ArrowLeft size={15} /> {t('cw.back')}</Link>

      <section className="vs-in rounded-2xl border p-4 sm:p-5" style={surface}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip s={work.status} />
          <span className="text-xs text-gray-500">{work.subject} · {t('vs.sem', { n: work.semester })} {work.academic_year}–{work.academic_year + 1}</span>
        </div>
        {isStudent && ['proposed', 'rejected'].includes(work.status) ? (
          <div className="mt-2 flex gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} className={`${field} font-semibold`} style={surface} />
            {title.trim() !== work.title && <button disabled={busy} onClick={() => upd({ title: title.trim(), ...(work.status === 'rejected' ? { status: 'proposed' } : {}) })} className={`${btn} shrink-0 text-white`} style={{ background: RED }}>{t(work.status === 'rejected' ? 'cw.resend' : 'cw.save')}</button>}
          </div>
        ) : (
          <h1 className="mt-2 font-display text-xl font-bold sm:text-2xl">{work.title}</h1>
        )}
        <p className="mt-1 text-sm text-gray-500">
          {!isStudent && <>{work.student ?? '—'}{work.group ? ` · ${work.group}` : ''} · </>}
          {t('cw.supervisor_is', { name: work.supervisor ?? '—' })}
        </p>

        {/* путь работы */}
        <div className="mt-4 grid grid-cols-4 gap-1.5">
          {steps.map((s, i) => {
            const on = work.status !== 'rejected' && i <= cur
            return (
              <div key={s} className="text-center">
                <div className="cw-step h-1.5 rounded-full" style={{ background: on ? CW_STATUS[work.status].color : work.status === 'rejected' && i === 0 ? '#dc2626' : 'var(--color-border)', animationDelay: `${i * 0.12}s` }} />
                <p className="mt-1 text-[11px] font-medium" style={{ color: on ? CW_STATUS[work.status].color : undefined }}>{t(`cw.st_${s}` as Key)}</p>
              </div>
            )
          })}
        </div>

        {work.status === 'rejected' && work.reject_reason && <p className="mt-3 rounded-lg px-3 py-2 text-sm text-red-800" style={{ background: '#FEE2E2' }}>{t('cw.reason')}: {work.reject_reason}</p>}
        {work.status === 'defended' && (
          <div className="mt-4 flex items-center gap-3 rounded-xl p-3" style={{ background: '#DCFCE7' }}>
            <Award size={28} className="text-green-700" />
            <div><p className="text-sm font-semibold text-green-800">{t('cw.defended_on', { d: work.defense_date ? fmtDM(work.defense_date + 'T12:00:00+05:00') : '—' })}</p></div>
            <span className="vs-total ml-auto rounded-xl bg-green-600 px-3 py-1 text-2xl font-black text-white">{work.grade}</span>
          </div>
        )}
        {work.status !== 'defended' && work.defense_date && <p className="mt-3 flex items-center gap-1.5 text-sm"><CalendarDays size={15} style={{ color: RED }} /> {t('cw.defense_at', { d: fmtDM(work.defense_date + 'T12:00:00+05:00') })}</p>}
        {work.supervisor_note && !sup && <p className="mt-3 rounded-lg border-l-4 px-3 py-2 text-sm" style={{ borderColor: '#2563eb', background: 'var(--color-bg)' }}><b>{t('cw.note')}:</b> {work.supervisor_note}</p>}
        {err && <p className="mt-3 text-sm text-red-600">{err}</p>}

        {/* действия студента */}
        {isStudent && work.status === 'approved' && (
          <button disabled={busy || files.length === 0} onClick={() => upd({ status: 'submitted' })} className={`${btn} mt-4 text-white`} style={{ background: '#7c3aed' }}><Send size={15} /> {t('cw.submit')}</button>
        )}
        {isStudent && work.status === 'approved' && files.length === 0 && <p className="mt-1 text-xs text-gray-500">{t('cw.submit_hint')}</p>}
        {(isStudent && ['proposed', 'rejected'].includes(work.status)) || role === 'staff' ? (
          confirmDel === 'work'
            ? <button onClick={deleteWork} className={`${btn} mt-4 ml-2 bg-red-600 text-white`}>{t('cw.confirm_delete')}</button>
            : <button onClick={() => setConfirmDel('work')} className={`${btn} mt-4 ml-2 border text-red-600`} style={surface}><Trash2 size={14} /> {t('cw.delete')}</button>
        ) : null}
      </section>

      {/* панель руководителя */}
      {sup && (
        <section className="vs-in space-y-3 rounded-2xl border p-4" style={surface}>
          <h2 className="font-semibold">{t('cw.sup_panel')}</h2>
          {work.status === 'proposed' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => upd({ status: 'approved', reject_reason: null })} className={`${btn} text-white`} style={{ background: '#16a34a' }}><Check size={15} /> {t('cw.approve')}</button>
                <button disabled={busy || reason.trim().length < 3} onClick={() => upd({ status: 'rejected', reject_reason: reason.trim() })} className={`${btn} text-white`} style={{ background: '#dc2626' }}>{t('cw.reject')}</button>
              </div>
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder={t('cw.reason_ph')} className={field} style={surface} />
            </div>
          )}
          {work.status === 'submitted' && (
            <button disabled={busy} onClick={() => upd({ status: 'approved' })} className={`${btn} border`} style={surface}>{t('cw.return')}</button>
          )}
          <label className="block text-sm font-medium">{t('cw.note')}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} placeholder={t('cw.note_ph')} className={`${field} mt-1`} style={surface} />
          </label>
          {['approved', 'submitted', 'defended'].includes(work.status) && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm font-medium">{t('cw.defense_date')}<DateField min={almatyToday()} value={date} onChange={(e) => setDate(e.target.value)} className={`${field} mt-1`} style={surface} /></label>
              <label className="text-sm font-medium">{t('cw.grade')}<input type="number" min={0} max={100} value={grade} onChange={(e) => setGrade(e.target.value)} className={`${field} mt-1 w-24`} style={surface} /></label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => upd({ supervisor_note: note.trim() || null, ...(['approved', 'submitted', 'defended'].includes(work.status) ? { defense_date: date || null } : {}) })} className={`${btn} border`} style={surface}>{t('cw.save')}</button>
            {['submitted', 'defended'].includes(work.status) && (
              <button disabled={busy || grade === '' || Number(grade) < 0 || Number(grade) > 100}
                onClick={() => upd({ status: 'defended', grade: Math.round(Number(grade)), defense_date: date || today, supervisor_note: note.trim() || null })}
                className={`${btn} text-white`} style={{ background: '#15803d' }}><Award size={15} /> {t('cw.set_grade')}</button>
            )}
          </div>
        </section>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {/* этапы */}
        <section className="vs-in rounded-2xl border p-4" style={surface}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">{t('cw.stages')}</h2>
            {stages.length > 0 && <span className="text-xs font-semibold text-gray-500">{doneN}/{stages.length}</span>}
          </div>
          {stages.length > 0 && <div className="mb-3 h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}><div className="h-full rounded-full" style={{ width: `${pct}%`, background: '#16a34a', transition: 'width .4s ease' }} /></div>}
          <div className="space-y-1.5">
            {stages.map((s) => {
              const late = !s.done && s.due_date && s.due_date < today
              const can = isStudent || sup
              return (
                <div key={s.id} className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-sm" style={{ borderColor: late ? '#fca5a5' : 'var(--color-border)' }}>
                  <button disabled={!can || busy} onClick={() => run(() => createClient().from('course_work_stages').update({ done: !s.done }).eq('id', s.id))}
                    className={`cw-check flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${s.done ? 'is-on' : ''}`} style={{ borderColor: s.done ? '#16a34a' : 'var(--color-border)', background: s.done ? '#16a34a' : 'transparent' }} aria-label={s.title}>
                    {s.done && <Check size={13} className="text-white" />}
                  </button>
                  <span className={`min-w-0 flex-1 ${s.done ? 'text-gray-400 line-through' : ''}`}>{s.title}</span>
                  {s.due_date && <span className={`text-xs ${late ? 'font-semibold text-red-600' : 'text-gray-500'}`}>{fmtDM(s.due_date + 'T12:00:00+05:00')}</span>}
                  {sup && <button onClick={() => run(() => createClient().from('course_work_stages').delete().eq('id', s.id))} className="text-gray-400 hover:text-red-600" aria-label={t('cw.delete')}><Trash2 size={13} /></button>}
                </div>
              )
            })}
            {stages.length === 0 && <p className="py-3 text-center text-xs text-gray-400">{t('cw.stages_empty')}</p>}
          </div>
          {sup && work.status !== 'proposed' && work.status !== 'rejected' && (
            <form onSubmit={async (e) => { e.preventDefault(); if (newStage.title.trim().length < 2) return; if (await run(() => createClient().from('course_work_stages').insert({ work_id: work.id, title: newStage.title.trim().slice(0, 120), due_date: newStage.due || null, sort: stages.length + 1 }))) setNewStage({ title: '', due: '' }) }}
              className="mt-2 flex gap-1.5">
              <input value={newStage.title} onChange={(e) => setNewStage({ ...newStage, title: e.target.value })} placeholder={t('cw.stage_ph')} className={field} style={surface} />
              <DateField min={almatyToday()} value={newStage.due} onChange={(e) => setNewStage({ ...newStage, due: e.target.value })} className="rounded-lg border px-2 text-sm" style={surface} />
              <button className="rounded-lg px-2.5 text-white" style={{ background: RED }} aria-label={t('cw.add_stage')}><Plus size={16} /></button>
            </form>
          )}
        </section>

        {/* файлы */}
        <section className="vs-in rounded-2xl border p-4" style={surface}>
          <h2 className="mb-2 font-semibold">{t('cw.files')}</h2>
          {role !== 'parent' && (sup || !['submitted', 'defended'].includes(work.status)) && (
            <label className={`mb-3 flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-3 py-4 text-center text-sm ${busy ? 'opacity-60' : ''}`} style={{ borderColor: 'var(--color-border)' }}>
              <Upload size={20} style={{ color: RED }} />
              <span className="font-medium">{busy ? t('cw.uploading') : t('cw.upload')}</span>
              <span className="text-xs text-gray-500">{t('cw.upload_hint')}</span>
              <input type="file" className="hidden" disabled={busy} accept=".pdf,.doc,.docx,.ppt,.pptx,.zip" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          )}
          <div className="space-y-1.5">
            {files.map((f) => (
              <div key={f.id} className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                <button onClick={() => download(f)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <FileDown size={16} className="shrink-0" style={{ color: RED }} />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                </button>
                <span className="shrink-0 text-[11px] text-gray-500">{fmtSize(f.size)} · {fmtDM(f.created_at)}</span>
                {(sup || (f.uploaded_by === me && !['submitted', 'defended'].includes(work.status))) && (confirmDel === f.id
                  ? <button onClick={() => removeFile(f)} className="rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">{t('cw.confirm_delete')}</button>
                  : <button onClick={() => setConfirmDel(f.id)} className="text-gray-400 hover:text-red-600" aria-label={t('cw.delete')}><Trash2 size={13} /></button>)}
              </div>
            ))}
            {files.length === 0 && <p className="py-3 text-center text-xs text-gray-400">{t('cw.files_empty')}</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
