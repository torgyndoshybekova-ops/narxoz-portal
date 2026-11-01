'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BookText, Plus, ChevronRight, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { dbMsg } from '@/lib/dbError'
import { CW_STATUS, type CourseWork, type CwStatus } from '@/lib/coursework'

const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }
const RED = 'var(--color-primary)'
const field = 'w-full rounded-lg border px-3 py-2 text-sm'

export function StatusChip({ s }: { s: CwStatus }) {
  const { t } = useI18n()
  return <span className="cw-chip shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ color: CW_STATUS[s].color, background: CW_STATUS[s].bg }}>{t(`cw.st_${s}` as Key)}</span>
}

export default function CourseworkList({ role, me, works, options, year, sem }: {
  role: string; me: string; works: CourseWork[]; options: { subject_id: string; subject: string; teacher_id: string; teacher: string }[]; year: number; sem: 1 | 2
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [form, setForm] = useState(false)
  const [pick, setPick] = useState('')
  const [title, setTitle] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<CwStatus | 'all'>('all')
  const [q, setQ] = useState('')
  const isStudent = role === 'student'
  const taken = new Set(works.filter((w) => w.student_id === me && w.academic_year === year && w.semester === sem).map((w) => w.subject_id))
  const free = options.filter((o) => !taken.has(o.subject_id))

  async function propose(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const o = options.find((x) => `${x.subject_id}:${x.teacher_id}` === pick)
    if (!o) return setErr(t('cw.pick_subject'))
    if (title.trim().length < 5) return setErr(t('cw.title_short'))
    setBusy(true)
    const { data, error } = await createClient().from('course_works')
      .insert({ student_id: me, subject_id: o.subject_id, supervisor_id: o.teacher_id, academic_year: year, semester: sem, title: title.trim() })
      .select('id').single()
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? t('cw.dup') : dbMsg(error.message, t))
    router.push(`/coursework/${data.id}`)
  }

  const counts = works.reduce<Record<string, number>>((a, w) => ({ ...a, [w.status]: (a[w.status] || 0) + 1 }), {})
  const shown = works.filter((w) => (filter === 'all' || w.status === filter) &&
    (!q || `${w.title} ${w.student ?? ''} ${w.subject ?? ''} ${w.group ?? ''}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: RED }}><BookText size={14} /> {t('cw.kicker')}</p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t(isStudent ? 'cw.my_title' : role === 'teacher' ? 'cw.sup_title' : role === 'parent' ? 'cw.child_title' : 'cw.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('cw.sub')}</p>
        </div>
        {isStudent && free.length > 0 && (
          <button onClick={() => setForm(!form)} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white" style={{ background: RED }}><Plus size={16} /> {t('cw.propose')}</button>
        )}
      </div>

      {form && (
        <form onSubmit={propose} className="vs-in space-y-3 rounded-2xl border p-4" style={surface}>
          <label className="block text-sm font-medium">{t('cw.subject')}
            <select value={pick} onChange={(e) => setPick(e.target.value)} className={`${field} mt-1`} style={surface}>
              <option value="">—</option>
              {free.map((o) => <option key={`${o.subject_id}:${o.teacher_id}`} value={`${o.subject_id}:${o.teacher_id}`}>{o.subject} · {o.teacher}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">{t('cw.topic')}
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder={t('cw.topic_ph')} className={`${field} mt-1`} style={surface} />
          </label>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-full px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" style={{ background: RED }}>{t('cw.send')}</button>
            <button type="button" onClick={() => setForm(false)} className="rounded-full border px-4 py-2 text-sm" style={surface}>{t('cw.cancel')}</button>
          </div>
          <p className="text-xs text-gray-500">{t('cw.propose_hint')}</p>
        </form>
      )}

      {!isStudent && works.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'proposed', 'approved', 'submitted', 'defended', 'rejected'] as const).map((s) => (
            <button key={s} onClick={() => setFilter(s)} className="rounded-full border px-3 py-1 text-xs font-medium"
              style={filter === s ? { background: RED, color: '#fff', borderColor: RED } : surface}>
              {s === 'all' ? t('cw.all') : t(`cw.st_${s}` as Key)} {s === 'all' ? works.length : counts[s] || 0}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm" style={surface}>
            <Search size={14} className="text-gray-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cw.search')} className="w-36 bg-transparent outline-none" />
          </label>
        </div>
      )}

      <div className="space-y-2">
        {shown.map((w, i) => {
          const step = CW_STATUS[w.status].step
          return (
            <Link key={w.id} href={`/coursework/${w.id}`} className="vs-in vs-row flex items-center gap-3 rounded-2xl border p-3 sm:p-4" style={{ ...surface, animationDelay: `${Math.min(i, 12) * 0.04}s` }}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip s={w.status} />
                  <span className="text-xs text-gray-500">{w.subject} · {t('vs.sem', { n: w.semester })} {w.academic_year}–{w.academic_year + 1}</span>
                </div>
                <p className="mt-1 truncate font-semibold">{w.title}</p>
                <p className="truncate text-xs text-gray-500">{isStudent ? t('cw.supervisor_is', { name: w.supervisor ?? '—' }) : `${w.student ?? '—'}${w.group ? ' · ' + w.group : ''}`}</p>
                {/* путь работы: тема → утверждена → сдана → защищена */}
                <div className="mt-2 flex gap-1">
                  {[0, 1, 2, 3].map((k) => <span key={k} className="h-1 flex-1 rounded-full" style={{ background: w.status === 'rejected' ? (k === 0 ? '#dc2626' : 'var(--color-border)') : k <= step ? CW_STATUS[w.status].color : 'var(--color-border)' }} />)}
                </div>
              </div>
              {w.grade != null && <span className="vs-total rounded-xl px-3 py-1 text-lg font-black text-white" style={{ background: w.grade >= 50 ? '#16a34a' : '#dc2626' }}>{w.grade}</span>}
              <ChevronRight size={18} className="shrink-0 text-gray-400" />
            </Link>
          )
        })}
        {shown.length === 0 && <p className="rounded-2xl border border-dashed py-10 text-center text-sm text-gray-400" style={{ borderColor: 'var(--color-border)' }}>{t(isStudent ? (free.length ? 'cw.empty_student' : 'cw.empty_nosubj') : 'cw.empty')}</p>}
      </div>
    </div>
  )
}
