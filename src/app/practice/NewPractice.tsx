'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { cardStyle } from '@/components/adminStyles'
import { notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import type { Key } from '@/lib/i18n/dict'
import { Plus } from 'lucide-react'
import DateField from '@/components/DateField'
import { almatyToday } from '@/lib/dates'

// Форма создания практики (преподаватель группы / завуч / админ). Руководитель по умолчанию — автор.
export default function NewPractice({ groups }: { groups: { id: string; name: string }[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ group_id: groups[0]?.id ?? '', kind: 'educational', title: '', company: '', description: '', starts_on: '', ends_on: '', result_type: 'credit' })
  const input = 'mt-1 w-full rounded-lg border px-3 py-2 text-sm text-[var(--color-text)] outline-none focus:ring-2'
  const st = { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { data, error } = await supabase.from('practices').insert({
      ...f, title: f.title.trim(), company: f.company.trim() || null, description: f.description.trim() || null, supervisor_id: user?.id ?? null,
    }).select('id').single()
    setBusy(false)
    if (error || !data) return notifyError(dbMsg(error?.message, t))
    router.push(`/practice/${data.id}`)
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
        <Plus size={16} /> {t('pr.new')}
      </button>
    )
  }
  return (
    <form onSubmit={create} className="mb-4 grid gap-3 rounded-xl border p-4 sm:grid-cols-2" style={cardStyle}>
      <label className="text-xs text-gray-500">{t('pr.f_group')}
        <select className={input} style={st} value={f.group_id} onChange={(e) => setF({ ...f, group_id: e.target.value })}>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-gray-500">{t('pr.f_kind')}
        <select className={input} style={st} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          {['educational', 'production', 'pre_diploma', 'other'].map((k) => <option key={k} value={k}>{t(`pr.k_${k}` as Key)}</option>)}
        </select>
      </label>
      <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_title')}
        <input required minLength={2} maxLength={200} className={input} style={st} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </label>
      <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_company')}
        <input maxLength={200} className={input} style={st} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} />
      </label>
      <label className="text-xs text-gray-500">{t('pr.f_from')}
        <DateField required min={almatyToday()} className={input} style={st} value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value, ends_on: f.ends_on && f.ends_on < e.target.value ? e.target.value : f.ends_on })} />
      </label>
      <label className="text-xs text-gray-500">{t('pr.f_to')}
        <DateField required min={f.starts_on || almatyToday()} className={input} style={st} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} />
      </label>
      <label className="text-xs text-gray-500">{t('pr.f_result')}
        <select className={input} style={st} value={f.result_type} onChange={(e) => setF({ ...f, result_type: e.target.value })}>
          <option value="credit">{t('pr.r_credit')}</option>
          <option value="grade">{t('pr.r_grade')}</option>
        </select>
      </label>
      <label className="text-xs text-gray-500 sm:col-span-2">{t('pr.f_desc')}
        <textarea rows={3} maxLength={2000} className={input} style={st} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={busy} className="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60" style={{ background: 'var(--color-primary)' }}>{t('pr.create')}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border px-3 py-2 text-sm" style={st}>{t('pr.cancel')}</button>
      </div>
    </form>
  )
}
