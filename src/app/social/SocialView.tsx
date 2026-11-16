'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { HandHeart, Plus, X, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { inputClass, inputStyle } from '@/components/adminStyles'
import DateField from '@/components/DateField'
import { BENEFITS, SUPPORT_KINDS, fmtDate, surface, todayAlmaty, type Benefit, type SupportKind } from '@/lib/health'

export type SocialStudent = { id: string; name: string; group: string | null }
export type BenefitRow = { id: string; student_id: string; category: Benefit; note: string | null; doc_until: string | null; created_at: string }
export type SupportRow = { id: string; student_id: string; kind: SupportKind; note: string | null; given_on: string }

export default function SocialView({ me, students, benefits, support }: { me: string; students: SocialStudent[]; benefits: BenefitRow[]; support: SupportRow[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const today = todayAlmaty()
  const [q, setQ] = useState('')
  const [sid, setSid] = useState('')
  const [cat, setCat] = useState<Benefit>('low_income')
  const [until, setUntil] = useState('')
  const [bNote, setBNote] = useState('')
  const [kind, setKind] = useState<SupportKind>('meals')
  const [date, setDate] = useState(today)
  const [sNote, setSNote] = useState('')
  const [err, setErr] = useState('')

  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students])
  const found = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    return students.filter((x) => x.name.toLowerCase().includes(s) || (x.group || '').toLowerCase().includes(s)).slice(0, 8)
  }, [q, students])
  // студенты с льготами — по одному блоку на человека
  const people = useMemo(() => {
    const m = new Map<string, { b: BenefitRow[]; s: SupportRow[] }>()
    for (const b of benefits) (m.get(b.student_id) ?? m.set(b.student_id, { b: [], s: [] }).get(b.student_id)!).b.push(b)
    for (const s of support) m.get(s.student_id)?.s.push(s)
    return [...m.entries()].sort((a, b) => (byId.get(a[0])?.name || '').localeCompare(byId.get(b[0])?.name || '', 'ru'))
  }, [benefits, support, byId])
  const picked = sid ? byId.get(sid) : null

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setErr('')
    const { error } = await p
    if (error) return setErr(dbMsg(error.message, t))
    router.refresh()
  }
  const sb = () => createClient()

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#15803D' }}>
          <HandHeart size={22} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('hl.s_title')}</h1>
          <p className="text-sm text-gray-500">{t('hl.s_sub')}</p>
        </div>
      </div>

      <section className="space-y-4 rounded-xl border p-5" style={surface}>
        {/* выбор студента */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-3 text-gray-400" />
          <input value={picked ? `${picked.name}${picked.group ? ' · ' + picked.group : ''}` : q}
            onChange={(e) => { setSid(''); setQ(e.target.value) }} placeholder={t('hl.s_search')}
            className={`${inputClass} pl-9`} style={inputStyle} />
          {!picked && found.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border shadow-lg" style={surface}>
              {found.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => { setSid(s.id); setQ('') }} className="w-full px-3 py-2 text-left text-sm hover:bg-black/5">
                    {s.name}{s.group ? <span className="text-gray-500"> · {s.group}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {picked && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-lg border p-3" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-sm font-medium">{t('hl.s_add_benefit')}</p>
              <select value={cat} onChange={(e) => setCat(e.target.value as Benefit)} aria-label={t('hl.s_category')} className={inputClass} style={inputStyle}>
                {BENEFITS.map((b) => <option key={b} value={b}>{t(`hl.b_${b}`)}</option>)}
              </select>
              <label className="block text-xs text-gray-500">
                {t('hl.s_doc_until')}
                <DateField min={today} value={until} onChange={(e) => setUntil(e.target.value)} className={`${inputClass} mt-1`} style={inputStyle} />
              </label>
              <input value={bNote} onChange={(e) => setBNote(e.target.value)} maxLength={500} placeholder={t('hl.s_note')} className={inputClass} style={inputStyle} />
              <button type="button" onClick={() => run(sb().from('social_benefits').insert({ student_id: sid, category: cat, doc_until: until || null, note: bNote.trim() || null, created_by: me })).then(() => setBNote(''))}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white" style={{ background: '#15803D' }}>
                <Plus size={14} /> {t('hl.s_add_benefit')}
              </button>
            </div>
            <div className="space-y-2 rounded-lg border p-3" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-sm font-medium">{t('hl.s_add_support')}</p>
              <select value={kind} onChange={(e) => setKind(e.target.value as SupportKind)} aria-label={t('hl.s_kind')} className={inputClass} style={inputStyle}>
                {SUPPORT_KINDS.map((k) => <option key={k} value={k}>{t(`hl.sk_${k}`)}</option>)}
              </select>
              <label className="block text-xs text-gray-500">
                {t('hl.s_date')}
                <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={`${inputClass} mt-1`} style={inputStyle} />
              </label>
              <input value={sNote} onChange={(e) => setSNote(e.target.value)} maxLength={500} placeholder={t('hl.s_note')} className={inputClass} style={inputStyle} />
              <button type="button" onClick={() => run(sb().from('social_support').insert({ student_id: sid, kind, given_on: date, note: sNote.trim() || null, created_by: me })).then(() => setSNote(''))}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white" style={{ background: '#15803D' }}>
                <Plus size={14} /> {t('hl.s_add_support')}
              </button>
            </div>
          </div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-medium text-gray-500">{t('hl.s_list')} · {people.length}</h2>
        {people.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-gray-500" style={surface}>{t('hl.s_none')}</div>
        ) : (
          <ul className="space-y-3">
            {people.map(([id, v]) => {
              const s = byId.get(id)
              return (
                <li key={id} className="space-y-2 rounded-xl border p-4" style={surface}>
                  <button type="button" onClick={() => { setSid(id); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="text-left font-semibold hover:underline">
                    {s?.name || '—'}{s?.group ? <span className="font-normal text-gray-500"> · {s.group}</span> : null}
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {v.b.map((b) => {
                      const expired = !!b.doc_until && b.doc_until < today
                      return (
                        <span key={b.id} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs"
                          style={{ background: expired ? 'rgba(185,28,28,.1)' : 'rgba(22,128,61,.1)', color: expired ? '#B91C1C' : '#15803D' }}
                          title={b.note || undefined}>
                          {t(`hl.b_${b.category}`)}{b.doc_until ? ` · ${fmtDate(b.doc_until)}` : ''}{expired ? ` · ${t('hl.s_expired')}` : ''}
                          <button type="button" aria-label={t('hl.s_remove')} onClick={() => run(sb().from('social_benefits').delete().eq('id', b.id))}><X size={12} /></button>
                        </span>
                      )
                    })}
                  </div>
                  {v.s.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-gray-600">
                      {v.s.slice(0, 6).map((x) => (
                        <li key={x.id} className="flex items-center gap-2">
                          <span>{fmtDate(x.given_on)} — {t(`hl.sk_${x.kind}`)}{x.note ? ` (${x.note})` : ''}</span>
                          <button type="button" aria-label={t('hl.s_remove')} onClick={() => run(sb().from('social_support').delete().eq('id', x.id))} className="text-gray-400 hover:text-red-600"><X size={11} /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
