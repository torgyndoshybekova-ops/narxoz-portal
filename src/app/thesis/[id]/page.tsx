import { done, failed, applied } from '@/lib/feedback'
import DateField from '@/components/DateField'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import FileUpload from './FileUpload'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { STATUS, fmtDate, fmtSize, gradeStyle } from '@/lib/thesis'
import { fmtDateTime } from '@/lib/guardTime'
import { ArrowLeft, Check, Trash2, Download, Plus, FileText } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { almatyToday } from '@/lib/dates'
import AfterCollegeLink from '@/components/AfterCollegeLink'
import { isNonAcademic } from '@/lib/academicRoles'

async function updateThesis(formData: FormData) {
  'use server'
  const id = String(formData.get('thesis_id') || '')
  const title = String(formData.get('title') || '').trim().slice(0, 200)
  const description = String(formData.get('description') || '').trim().slice(0, 2000)
  const supervisorId = String(formData.get('supervisor_id') || '')
  if (!id || !title || !supervisorId) return
  const supabase = await createClient()
  applied(`/thesis/${id}`, await supabase
    .from('theses')
    .update({
      title,
      description: description || null,
      supervisor_id: supervisorId,
      status: 'pending',
      reject_reason: null,
    })
    .eq('id', id)
    .select('id'))
  revalidatePath(`/thesis/${id}`)
  revalidatePath('/thesis')
  done(`/thesis/${id}`, 'fb.saved')
}

async function approveThesis(formData: FormData) {
  'use server'
  const id = String(formData.get('thesis_id') || '')
  if (!id) return
  const supabase = await createClient()
  applied(`/thesis/${id}`, await supabase.from('theses').update({ status: 'approved', reject_reason: null }).eq('id', id).in('status', ['pending', 'rejected']).select('id'))
  revalidatePath(`/thesis/${id}`)
  revalidatePath('/thesis')
  done(`/thesis/${id}`, 'fb.approved')
}

async function rejectThesis(formData: FormData) {
  'use server'
  const id = String(formData.get('thesis_id') || '')
  const reason = String(formData.get('reason') || '').trim().slice(0, 1000)
  if (!id) return
  const supabase = await createClient()
  applied(`/thesis/${id}`, await supabase
    .from('theses')
    .update({ status: 'rejected', reject_reason: reason || null })
    .eq('id', id)
    .in('status', ['pending', 'approved']) // защищённую не отклонить
    .select('id'))
  revalidatePath(`/thesis/${id}`)
  revalidatePath('/thesis')
  done(`/thesis/${id}`, 'fb.rejected_sent')
}

async function saveDefense(formData: FormData) {
  'use server'
  const id = String(formData.get('thesis_id') || '')
  const date = String(formData.get('defense_date') || '')
  const gradeRaw = String(formData.get('defense_grade') || '').trim()
  const comment = String(formData.get('defense_comment') || '').trim().slice(0, 1000)
  if (!id) return
  const grade = gradeRaw === '' ? null : Math.round(Number(gradeRaw))
  const validGrade = grade !== null && Number.isFinite(grade) && grade >= 0 && grade <= 100
  const supabase = await createClient()
  applied(`/thesis/${id}`, await supabase
    .from('theses')
    .update({
      defense_date: date || null,
      defense_grade: validGrade ? grade : null,
      defense_comment: comment || null,
      status: validGrade ? 'defended' : 'approved',
    })
    .eq('id', id)
    .in('status', ['approved', 'defended'])
    .select('id'))
  revalidatePath(`/thesis/${id}`)
  revalidatePath('/thesis')
  done(`/thesis/${id}`, 'fb.saved')
}

async function addMilestone(formData: FormData) {
  'use server'
  const id = String(formData.get('thesis_id') || '')
  const title = String(formData.get('title') || '').trim().slice(0, 200)
  const due = String(formData.get('due_date') || '')
  if (!id || !title) return
  if (due && due < almatyToday()) failed(`/thesis/${id}`, 'date.no_past')
  const supabase = await createClient()
  applied(`/thesis/${id}`, await supabase.from('thesis_milestones').insert({ thesis_id: id, title, due_date: due || null }).select('id'))
  revalidatePath(`/thesis/${id}`)
  done(`/thesis/${id}`, 'fb.added')
}

async function toggleMilestone(formData: FormData) {
  'use server'
  const id = String(formData.get('id') || '')
  const thesisId = String(formData.get('thesis_id') || '')
  const isDone = String(formData.get('done')) === 'true'
  if (!id) return
  const supabase = await createClient()
  applied(`/thesis/${thesisId}`, await supabase.from('thesis_milestones').update({ done: isDone }).eq('id', id).select('id'))
  revalidatePath(`/thesis/${thesisId}`)
  done(`/thesis/${thesisId}`, 'fb.saved')
}

async function deleteMilestone(formData: FormData) {
  'use server'
  const id = String(formData.get('id') || '')
  const thesisId = String(formData.get('thesis_id') || '')
  if (!id) return
  const supabase = await createClient()
  applied(`/thesis/${thesisId}`, await supabase.from('thesis_milestones').delete().eq('id', id).select('id'))
  revalidatePath(`/thesis/${thesisId}`)
  done(`/thesis/${thesisId}`, 'fb.deleted')
}

async function deleteFile(formData: FormData) {
  'use server'
  const fileId = String(formData.get('file_id') || '')
  const thesisId = String(formData.get('thesis_id') || '')
  if (!fileId) return
  const supabase = await createClient()
  const res = await supabase.from('thesis_files').delete().eq('id', fileId).select('storage_path')
  applied(`/thesis/${thesisId}`, res)
  const rows = res.data
  const path = rows?.[0]?.storage_path
  if (path) await supabase.storage.from('theses').remove([path])
  revalidatePath(`/thesis/${thesisId}`)
  done(`/thesis/${thesisId}`, 'fb.file_removed')
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 mt-8 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
      {children}
    </h2>
  )
}

export default async function ThesisDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, lang } = await getI18n()
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const { data: thesis } = await supabase.from('theses').select('*').eq('id', id).maybeSingle()
  if (!thesis) redirect('/thesis')

  const isOwner = thesis.student_id === user.id
  const isStaff = profile.role === 'admin' || thesis.supervisor_id === user.id
  const canEditProgress = isOwner || isStaff
  const canEditThesis = isOwner && (thesis.status === 'pending' || thesis.status === 'rejected')

  const [studentRes, supervisorRes, milestonesRes, filesRes] = await Promise.all([
    supabase.from('profiles').select('full_name, email, avatar_url').eq('id', thesis.student_id).maybeSingle(),
    supabase.from('profiles').select('full_name, email, avatar_url').eq('id', thesis.supervisor_id).maybeSingle(),
    supabase.from('thesis_milestones').select('*').eq('thesis_id', id).order('due_date', { ascending: true, nullsFirst: false }).order('created_at'),
    supabase.from('thesis_files').select('*').eq('thesis_id', id).order('created_at', { ascending: false }),
  ])
  const teachersRes = canEditThesis
    ? await supabase.from('profiles').select('id, full_name, email').eq('role', 'teacher').order('full_name')
    : null

  const student = studentRes.data
  const supervisor = supervisorRes.data
  const milestones = milestonesRes.data ?? []
  const teachers = teachersRes?.data ?? []
  const studentName = student?.full_name || student?.email || '—'
  const supervisorName = supervisor?.full_name || supervisor?.email || '—'

  const files = await Promise.all(
    (filesRes.data ?? []).map(async (f) => {
      const { data } = await supabase.storage
        .from('theses')
        .createSignedUrl(f.storage_path, 3600, { download: f.file_name })
      return { ...f, url: data?.signedUrl ?? null }
    })
  )

  const st = STATUS[thesis.status] ?? STATUS.pending
  const today = almatyToday()
  const doneCount = milestones.filter((m) => m.done).length
  const progress = milestones.length ? Math.round((doneCount / milestones.length) * 100) : 0

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        {!isOwner && (
          <Link href="/thesis" className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:underline">
            <ArrowLeft size={14} /> {t('th.14')}
          </Link>
        )}
        {isOwner && <AfterCollegeLink t={t} />}

        <div className="rounded-2xl border p-5" style={cardStyle}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <h1 className="text-xl font-bold leading-snug sm:text-2xl" style={{ fontFamily: 'var(--font-display)' }}>
              {thesis.title}
            </h1>
            <span
              className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
              style={{ background: st.bg, color: st.color }}
            >
              {t(st.label)}
            </span>
          </div>
          {thesis.description && (
            <p className="mb-4 whitespace-pre-wrap text-sm text-gray-700">{thesis.description}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3">
              <Avatar name={studentName} role="student" avatarUrl={student?.avatar_url ?? null} size={36} />
              <div className="min-w-0">
                <div className="text-xs text-gray-500">{t('grades.95')}</div>
                <div className="truncate text-sm font-medium">{studentName}</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Avatar name={supervisorName} role="teacher" avatarUrl={supervisor?.avatar_url ?? null} size={36} />
              <div className="min-w-0">
                <div className="text-xs text-gray-500">{t('th.6')}</div>
                <div className="truncate text-sm font-medium">{supervisorName}</div>
              </div>
            </div>
          </div>

          {thesis.status === 'rejected' && (
            <div className="mt-4 rounded-lg p-3 text-sm" style={{ background: 'var(--tint-red)', color: '#C41230' }}>
              <div className="font-semibold">{t('th.15')}</div>
              {thesis.reject_reason && <div className="mt-1 whitespace-pre-wrap">{thesis.reject_reason}</div>}
            </div>
          )}

          {thesis.status === 'defended' && (
            <div className="mt-4 flex items-center gap-4 rounded-lg p-3" style={{ background: 'var(--tint-blue)' }}>
              <span
                className="inline-flex min-w-[56px] items-center justify-center rounded-lg px-3 py-2 text-xl font-bold"
                style={gradeStyle(thesis.defense_grade ?? 0)}
              >
                {thesis.defense_grade}
              </span>
              <div className="text-sm">
                <div className="font-semibold" style={{ color: '#1D4E89' }}>
                  {t('th.defense_grade', { date: thesis.defense_date ? ` · ${fmtDate(thesis.defense_date)}` : '' })}
                </div>
                {thesis.defense_comment && (
                  <div className="mt-0.5 whitespace-pre-wrap text-gray-700">{thesis.defense_comment}</div>
                )}
              </div>
            </div>
          )}
        </div>

        {canEditThesis && (
          <details open={thesis.status === 'rejected'} className="mt-4 rounded-xl border" style={cardStyle}>
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              {t('th.16')}
            </summary>
            <form
              action={updateThesis}
              className="flex flex-col gap-3 border-t p-4"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <input type="hidden" name="thesis_id" value={thesis.id} />
              <input
                name="title"
                required
                maxLength={200}
                defaultValue={thesis.title}
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              />
              <textarea
                name="description"
                rows={4}
                maxLength={2000}
                defaultValue={thesis.description || ''}
                placeholder={t('msg.49')}
                className={inputClass}
                style={inputStyle}
              />
              <select
                name="supervisor_id"
                required
                defaultValue={thesis.supervisor_id}
                className={inputClass + ' min-h-[44px]'}
                style={inputStyle}
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
              <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
                {t('th.8')}
              </button>
            </form>
          </details>
        )}

        {isStaff && thesis.status === 'pending' && (
          <form action={approveThesis} className="mt-4 rounded-xl border p-4" style={cardStyle}>
            <input type="hidden" name="thesis_id" value={thesis.id} />
            <div className="mb-2 text-sm font-medium">{t('th.17')}</div>
            <textarea
              name="reason"
              rows={3}
              placeholder={t('th.18')}
              className={inputClass}
              style={inputStyle}
            />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button
                type="submit"
                className="min-h-[44px] flex-1 rounded-lg px-4 text-sm font-medium text-white"
                style={{ background: '#15803D' }}
              >
                {t('th.19')}
              </button>
              <button
                type="submit"
                formAction={rejectThesis}
                className="min-h-[44px] flex-1 rounded-lg border px-4 text-sm font-medium"
                style={{ borderColor: 'var(--color-border)', color: '#C41230' }}
              >
                {t('ev.50')}
              </button>
            </div>
          </form>
        )}

        {isStaff && (thesis.status === 'approved' || thesis.status === 'defended') && (
          <details open={thesis.status === 'approved'} className="mt-4 rounded-xl border" style={cardStyle}>
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              {t('th.20')}
            </summary>
            <form
              action={saveDefense}
              className="flex flex-col gap-3 border-t p-4"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <input type="hidden" name="thesis_id" value={thesis.id} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t('th.21')}</label>
                  <input
                    type="date"
                    name="defense_date"
                    defaultValue={thesis.defense_date || ''}
                    className={inputClass + ' min-h-[44px]'}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t('th.22')}</label>
                  <input
                    type="number"
                    name="defense_grade"
                    min={0}
                    max={100}
                    inputMode="numeric"
                    defaultValue={thesis.defense_grade ?? ''}
                    className={inputClass + ' min-h-[44px]'}
                    style={inputStyle}
                  />
                </div>
              </div>
              <textarea
                name="defense_comment"
                rows={3}
                defaultValue={thesis.defense_comment || ''}
                placeholder={t('th.23')}
                className={inputClass}
                style={inputStyle}
              />
              <p className="text-xs text-gray-500">
                {t('th.24')}
              </p>
              <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
                {t('msg.52')}
              </button>
            </form>
          </details>
        )}

        <H2>{t('th.25')}</H2>
        {milestones.length > 0 && (
          <div className="mb-3">
            <div className="mb-1 flex justify-between text-xs text-gray-500">
              <span>
                {t('th.26', { doneCount, length: milestones.length })}
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--tint-neutral)' }}>
              <div className="h-full rounded-full" style={{ width: `${progress}%`, background: '#15803D' }} />
            </div>
          </div>
        )}
        <div className="overflow-hidden rounded-xl border" style={cardStyle}>
          {milestones.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-gray-500">{t('th.27')}</p>
          )}
          {milestones.map((m, i) => {
            const overdue = !m.done && m.due_date && m.due_date < today
            return (
              <div
                key={m.id}
                className="flex items-center gap-3 px-4 py-3"
                style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
              >
                <form action={toggleMilestone}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="thesis_id" value={thesis.id} />
                  <input type="hidden" name="done" value={String(!m.done)} />
                  <button
                    type="submit"
                    disabled={!canEditProgress}
                    aria-label={t('th.28')}
                    className="flex h-7 w-7 items-center justify-center rounded-full border"
                    style={
                      m.done
                        ? { background: '#15803D', borderColor: '#15803D', color: '#fff' }
                        : { borderColor: 'var(--color-border)', color: 'transparent' }
                    }
                  >
                    <Check size={14} />
                  </button>
                </form>
                <div className="min-w-0 flex-1">
                  <div className={'text-sm font-medium' + (m.done ? ' text-gray-400 line-through' : '')}>{m.title}</div>
                  {m.due_date && (
                    <div className="text-xs" style={{ color: overdue ? '#C41230' : '#6B7280' }}>
                      {overdue ? t('sched.72') : t('sched.73')}
                      {fmtDate(m.due_date)}
                    </div>
                  )}
                </div>
                {isStaff && (
                  <form action={deleteMilestone}>
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="thesis_id" value={thesis.id} />
                    <button type="submit" aria-label={t('th.29')} className="p-2 text-gray-400 hover:text-red-600">
                      <Trash2 size={16} />
                    </button>
                  </form>
                )}
              </div>
            )
          })}
        </div>

        {isStaff && (
          <form action={addMilestone} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input type="hidden" name="thesis_id" value={thesis.id} />
            <input
              name="title"
              required
              maxLength={200}
              placeholder={t('th.30')}
              className={inputClass + ' min-h-[44px] flex-1'}
              style={inputStyle}
            />
            <DateField name="due_date" min={today} className={inputClass + ' min-h-[44px] sm:!w-44'} style={inputStyle} />
            <button type="submit" className={buttonClass + ' inline-flex min-h-[44px] items-center justify-center gap-1'} style={buttonStyle}>
              <Plus size={16} /> {t('msg.56')}
            </button>
          </form>
        )}

        <H2>{t('th.31')}</H2>
        <div className="overflow-hidden rounded-xl border" style={cardStyle}>
          {files.length === 0 && <p className="px-4 py-6 text-center text-sm text-gray-500">{t('th.32')}</p>}
          {files.map((f, i) => (
            <div
              key={f.id}
              className="flex items-center gap-3 px-4 py-3"
              style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
            >
              <FileText size={18} className="shrink-0" style={{ color: 'var(--color-primary)' }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{f.file_name}</div>
                <div className="text-xs text-gray-500">
                  {fmtDateTime(f.created_at, lang)}
                  {f.size_bytes ? ` · ${fmtSize(f.size_bytes, lang)}` : ''}
                  {f.uploaded_by === thesis.student_id ? t('th.by_student') : t('th.by_sup')}
                </div>
              </div>
              {f.url && (
                <a href={f.url} aria-label={t('th.33')} className="p-2 text-gray-500 hover:text-[var(--color-primary)]">
                  <Download size={18} />
                </a>
              )}
              {(f.uploaded_by === user.id || profile.role === 'admin') && (
                <form action={deleteFile}>
                  <input type="hidden" name="file_id" value={f.id} />
                  <input type="hidden" name="thesis_id" value={thesis.id} />
                  <button type="submit" aria-label={t('th.34')} className="p-2 text-gray-400 hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>

        {canEditProgress && (
          <div className="mt-3">
            <FileUpload thesisId={thesis.id} userId={user.id} />
          </div>
        )}
      </div>
    </AppShell>
  )
}
