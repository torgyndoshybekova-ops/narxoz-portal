'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileHeart, Upload, ExternalLink, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import { CERT_TONE, fmtDate, surface, todayAlmaty, type Cert } from '@/lib/health'

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' }
const MAX = 10 * 1024 * 1024

export default function CertUpload({ studentId, isParent, certs }: { studentId: string; isParent: boolean; certs: Cert[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const today = todayAlmaty()
  const shift = (ymd: string, days: number) => new Date(new Date(ymd + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10)
  const minFrom = shift(today, -60)
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const maxTo = (() => { const m = shift(from, 30); const lim = shift(today, 30); return m < lim ? m : lim })()
  const [err, setErr] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function send() {
    setErr('')
    const days = (new Date(to).getTime() - new Date(from).getTime()) / 86400000
    if (!from || !to || !Number.isFinite(days) || days < 0 || days > 30 || from < minFrom || from > today || to > shift(today, 30)) return setErr(t('hl.c_bad_dates'))
    // HEIC у iPhone иногда приходит без типа — определяем по расширению
    const type = file?.type || (file && /\.heic$/i.test(file.name) ? 'image/heic' : '')
    if (!file || !TYPES[type] || file.size > MAX) return setErr(t('hl.c_bad_file'))
    setBusy(true)
    const sb = createClient()
    const path = `${studentId}/${crypto.randomUUID()}.${TYPES[type]}`
    const { error: upErr } = await sb.storage.from('medical').upload(path, file, { contentType: type })
    if (upErr) {
      setBusy(false)
      return setErr(dbMsg(upErr.message, t))
    }
    const { data: { user } } = await sb.auth.getUser()
    const { error } = await sb.from('med_certificates').insert({
      student_id: studentId, uploaded_by: user?.id, date_from: from, date_to: to,
      storage_path: path, file_name: file.name.slice(0, 200), note: note.trim() || null,
    })
    if (error) {
      await sb.storage.from('medical').remove([path]) // запись не создалась — файл не оставляем
      setBusy(false)
      return setErr(dbMsg(error.message, t))
    }
    setBusy(false)
    setFile(null)
    setNote('')
    if (input.current) input.current.value = ''
    router.refresh()
  }

  const removing = useRef(false)
  async function remove(c: Cert) {
    if (removing.current) return // защита от двойного нажатия
    removing.current = true
    try {
      await doRemove(c)
    } finally {
      removing.current = false
    }
  }
  async function doRemove(c: Cert) {
    const sb = createClient()
    const { data } = await sb.from('med_certificates').select('storage_path').eq('id', c.id).maybeSingle()
    // сначала файл (пока запись есть — политика хранилища его разрешает), потом запись
    if (data?.storage_path) {
      const { error: fileErr } = await sb.storage.from('medical').remove([data.storage_path])
      if (fileErr) return setErr(dbMsg(fileErr.message, t))
    }
    const { error } = await sb.from('med_certificates').delete().eq('id', c.id)
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }

  return (
    <section className="space-y-4 rounded-xl border p-5" style={surface}>
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><FileHeart size={18} className="text-red-600" /> {t('hl.c_title')}</h2>
        <p className="mt-1 text-sm text-gray-500">{t('hl.c_sub')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {/* справка — за прошедшую болезнь, поэтому даты в прошлом нужны; пределы те же, что проверяет база:
            начало — не раньше 60 дней назад и не позже сегодня, конец — не раньше начала и не дальше 30 дней от начала */}
        <label className="min-w-0 text-sm font-medium">
          {t('hl.c_from')}
          <input type="date" value={from} min={minFrom} max={today} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} className={`${inputClass} mt-1 min-w-0 appearance-none`} style={inputStyle} />
        </label>
        <label className="min-w-0 text-sm font-medium">
          {t('hl.c_to')}
          <input type="date" value={to} min={from} max={maxTo} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1 min-w-0 appearance-none`} style={inputStyle} />
        </label>
      </div>
      <label className="block text-sm font-medium">
        {t('hl.c_file')}
        <input ref={input} type="file" accept="image/*,.heic,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-2 file:text-sm file:font-medium" />
      </label>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('hl.note')} className={inputClass} style={inputStyle} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button type="button" onClick={send} disabled={busy}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-medium text-white disabled:opacity-60 sm:w-auto"
        style={{ background: 'var(--color-primary)' }}>
        <Upload size={16} /> {t('hl.c_send')}
      </button>

      <div>
        <h3 className="mb-2 text-sm font-medium text-gray-500">{t(isParent ? 'hl.c_child' : 'hl.c_mine')}</h3>
        {certs.length === 0 ? (
          <p className="text-sm text-gray-500">{t('hl.c_none')}</p>
        ) : (
          <ul className="divide-y rounded-lg border" style={{ borderColor: 'var(--color-border)' }}>
            {certs.map((c) => (
              <li key={c.id} className="space-y-1 px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{fmtDate(c.date_from)} – {fmtDate(c.date_to)}</span>
                  <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: CERT_TONE[c.status].bg, color: CERT_TONE[c.status].fg }}>
                    {t(c.status === 'pending' ? 'hl.c_pending' : c.status === 'approved' ? 'hl.c_approved' : 'hl.c_rejected')}
                    {c.status === 'approved' ? ` · ${t('hl.c_excused', { n: c.excused_count })}` : ''}
                  </span>
                </div>
                {c.review_note && <p className="text-xs text-gray-500">{c.review_note}</p>}
                <div className="flex gap-3 text-xs">
                  {c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gray-500 hover:underline"><ExternalLink size={12} /> {t('hl.c_open')}</a>}
                  {c.status === 'pending' && c.mine && (
                    <button type="button" onClick={() => remove(c)} className="inline-flex items-center gap-1 text-gray-500 hover:underline"><Trash2 size={12} /> {t('hl.c_delete')}</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
