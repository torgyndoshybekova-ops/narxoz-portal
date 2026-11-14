'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { cardStyle } from '@/components/adminStyles'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'
import { Plus, Trash2, BadgeCheck, ShieldOff, Paperclip, Link2, Printer, Pencil, X } from 'lucide-react'

// Свои достижения студента. Права проверяет база (RLS + триггер portfolio_items_guard):
// студент добавляет/правит своё (правка сбрасывает подтверждение), куратор/администрация только подтверждают.

export type Item = {
  id: string; student_id: string; kind: string; title: string; issuer: string | null
  issued_on: string | null; url: string | null; file_path: string | null; note: string | null
  verified_by: string | null; verified_at: string | null; created_at: string
}

const KINDS = ['certificate', 'course', 'olympiad', 'competition', 'project', 'volunteer', 'other'] as const
const MAX = 5 * 1024 * 1024
const TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']

export function PdfButton() {
  const { t } = useI18n()
  return (
    <button type="button" onClick={() => window.print()} title={t('pf.print_hint')}
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
      <Printer size={15} /> {t('pf.print')}
    </button>
  )
}

type Draft = { id?: string; kind: string; title: string; issuer: string; issued_on: string; url: string; note: string; file: File | null; file_path: string | null }
const empty: Draft = { kind: 'certificate', title: '', issuer: '', issued_on: '', url: '', note: '', file: null, file_path: null }

export default function PortfolioItems({ items, urls, canEdit, canVerify, studentId }: {
  items: Item[]; urls: Record<string, string>; canEdit: boolean; canVerify: boolean; studentId: string
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [stamped, setStamped] = useState<string | null>(null) // только что подтверждённое — штамп
  const fail = (m?: string) => notifyError(dbMsg(m, t) || t('pf.e_only'))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || busy) return
    if (draft.file && draft.file.size > MAX) return notifyError(t('pf.e_big'))
    if (draft.file && !TYPES.includes(draft.file.type)) return notifyError(t('pf.e_type'))
    setBusy(true)
    const supabase = createClient()
    let file_path = draft.file_path
    if (draft.file) {
      const ext = draft.file.type === 'application/pdf' ? 'pdf' : draft.file.type.split('/')[1]
      const path = `${studentId}/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from('portfolio').upload(path, draft.file, { contentType: draft.file.type })
      if (error) { setBusy(false); return fail(error.message) }
      file_path = path
    }
    const row = {
      kind: draft.kind, title: draft.title.trim(), issuer: draft.issuer.trim() || null,
      issued_on: draft.issued_on || null, url: draft.url.trim() || null, note: draft.note.trim() || null, file_path,
    }
    const { error } = draft.id
      ? await supabase.from('portfolio_items').update(row).eq('id', draft.id)
      : await supabase.from('portfolio_items').insert(row)
    setBusy(false)
    if (error) {
      // запись не сохранилась — убираем только что загруженный файл, старый остаётся
      if (draft.file && file_path) await supabase.storage.from('portfolio').remove([file_path])
      return fail(error.message)
    }
    // запись сохранилась — старый файл больше не нужен
    if (draft.file && draft.file_path && draft.file_path !== file_path) await supabase.storage.from('portfolio').remove([draft.file_path])
    setDraft(null)
    notify(t('pf.save'))
    router.refresh()
  }

  async function remove(it: Item) {
    if (!confirm(t('pf.delete_q'))) return
    const supabase = createClient()
    const { error } = await supabase.from('portfolio_items').delete().eq('id', it.id)
    if (error) return fail(error.message)
    if (it.file_path) await supabase.storage.from('portfolio').remove([it.file_path])
    router.refresh()
  }

  async function toggleVerify(it: Item) {
    const supabase = createClient()
    // verified_by/verified_at выставит триггер; передаём только «да/нет»
    const { error } = await supabase.from('portfolio_items').update({ verified_at: it.verified_at ? null : new Date().toISOString() }).eq('id', it.id)
    if (error) return fail(error.message)
    if (!it.verified_at) {
      setStamped(it.id)
      setTimeout(() => setStamped((s) => (s === it.id ? null : s)), 1600)
    }
    router.refresh()
  }

  const input = 'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2'
  const inputStyle = { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }
  // имя сайта для ссылки; кривой адрес (например, «https://[») не должен ронять страницу
  const host = (u: string) => { try { return new URL(u).hostname } catch { return u.slice(0, 40) } }
  const fmt = (d: string) => new Date(d + 'T12:00:00+05:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' })

  return (
    <section className="rounded-xl border p-4 sm:p-5" style={cardStyle}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('pf.my')}</h2>
          <p className="text-xs text-gray-500 print:hidden">{t('pf.my_hint')}</p>
        </div>
        {canEdit && !draft && (
          <button type="button" onClick={() => setDraft({ ...empty })}
            className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-medium print:hidden" style={inputStyle}>
            <Plus size={15} /> {t('pf.add')}
          </button>
        )}
      </div>

      {draft && (
        <form onSubmit={save} className="mb-4 grid gap-2 rounded-lg border p-3 sm:grid-cols-2 print:hidden" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
          <label className="text-xs text-gray-500">{t('pf.f_kind')}
            <select className={input} style={inputStyle} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
              {KINDS.map((k) => <option key={k} value={k}>{t(`pf.k_${k}` as Key)}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500">{t('pf.f_date')}
            <input type="date" className={input} style={inputStyle} value={draft.issued_on} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDraft({ ...draft, issued_on: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pf.f_title')}
            <input required minLength={2} maxLength={200} className={input} style={inputStyle} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500">{t('pf.f_issuer')}
            <input maxLength={200} className={input} style={inputStyle} value={draft.issuer} onChange={(e) => setDraft({ ...draft, issuer: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500">{t('pf.f_url')}
            <input type="url" pattern="https://.*" maxLength={500} placeholder="https://" className={input} style={inputStyle} value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pf.f_note')}
            <textarea maxLength={1000} rows={2} className={input} style={inputStyle} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">{t('pf.f_file')}
            <input type="file" accept=".pdf,image/png,image/jpeg,image/webp" className="mt-1 block w-full text-sm"
              onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null })} />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={busy} className="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('pf.save')}</button>
            <button type="button" onClick={() => setDraft(null)} className="rounded-lg border px-3 py-2 text-sm" style={inputStyle}><X size={15} /></button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-gray-500">{t('pf.none')}</p>
      ) : (
        <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {items.map((it) => (
            <li key={it.id} className="relative flex break-inside-avoid items-start gap-3 py-2.5">
              {stamped === it.id && <span className="pf-stamp" aria-hidden>✓ {t('pf.verified')}</span>}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {it.title}
                  {it.verified_at
                    ? <span className={`ml-2 inline-flex items-center gap-0.5 ${stamped === it.id ? 'pf-pop' : ''} rounded-full px-1.5 py-0.5 align-middle text-[10px] font-semibold`} style={{ background: 'var(--tint-green, #e7f6ec)', color: '#15803d' }}><BadgeCheck size={11} /> {t('pf.verified')}</span>
                    : <span className="ml-2 align-middle text-[10px] text-gray-400">{t('pf.unverified')}</span>}
                </p>
                <p className="text-xs text-gray-500">
                  {t(`pf.k_${it.kind}` as Key)}{it.issuer ? ` · ${it.issuer}` : ''}{it.issued_on ? ` · ${fmt(it.issued_on)}` : ''}
                </p>
                {it.note && <p className="mt-0.5 text-xs text-gray-600">{it.note}</p>}
                <div className="mt-1 flex flex-wrap gap-3 text-xs print:hidden">
                  {it.file_path && urls[it.file_path] && (
                    <a href={urls[it.file_path]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1" style={{ color: 'var(--color-primary)' }}><Paperclip size={12} /> {t('pf.open_file')}</a>
                  )}
                  {it.url && (
                    <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1" style={{ color: 'var(--color-primary)' }}><Link2 size={12} /> {host(it.url)}</a>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 gap-1 print:hidden">
                {canVerify && (
                  <button type="button" onClick={() => toggleVerify(it)} title={it.verified_at ? t('pf.unverify') : t('pf.verify')}
                    className="rounded-lg p-1.5 hover:bg-black/5" style={{ color: it.verified_at ? '#b45309' : '#15803d' }}>
                    {it.verified_at ? <ShieldOff size={16} /> : <BadgeCheck size={16} />}
                  </button>
                )}
                {canEdit && (
                  <>
                    <button type="button" title={t('pf.save')} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"
                      onClick={() => setDraft({ id: it.id, kind: it.kind, title: it.title, issuer: it.issuer ?? '', issued_on: it.issued_on ?? '', url: it.url ?? '', note: it.note ?? '', file: null, file_path: it.file_path })}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" title={t('pf.delete')} onClick={() => remove(it)} className="rounded-lg p-1.5 text-gray-500 hover:bg-black/5"><Trash2 size={15} /></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
