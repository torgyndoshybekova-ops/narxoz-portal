import { done, failed } from '@/lib/feedback'
import AskGradeLink from '@/components/AskGradeLink'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import AiReviewButton from './AiReviewButton'
import Avatar from '@/components/Avatar'
import HomeworkFileUpload from './HomeworkFileUpload'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDueShort, isOverdue, fmtSize } from '@/lib/homework'
import { gradeStyle } from '@/lib/thesis'
import { ArrowLeft, Download, FileText, Trash2 } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import { requireActionRole } from '@/lib/actionRole'
import { isNonAcademic } from '@/lib/academicRoles'

async function submitAnswer(formData: FormData) {
  'use server'
  const homeworkId = String(formData.get('homework_id') || '')
  const text = String(formData.get('answer_text') || '').trim().slice(0, 4000)
  if (!homeworkId) return

  const supabase = await createClient()
  // сдавать ответ может только студент (точные права — в RLS)
  const user = await requireActionRole(supabase, `/homework/${homeworkId}`, ['student'])

  const { error } = await supabase
    .from('homework_submissions')
    .upsert(
      { homework_id: homeworkId, student_id: user.id, answer_text: text || null, submitted_at: new Date().toISOString() },
      { onConflict: 'homework_id,student_id' }
    )
  if (error) failed(`/homework/${homeworkId}`, error.message)

  revalidatePath(`/homework/${homeworkId}`)
  done(`/homework/${homeworkId}`, 'fb.answer_sent')
}

async function removeFile(formData: FormData) {
  'use server'
  const submissionId = String(formData.get('submission_id') || '')
  const homeworkId = String(formData.get('homework_id') || '')
  if (!submissionId) return
  const supabase = await createClient()
  await requireActionRole(supabase, `/homework/${homeworkId}`, ['student', 'teacher', 'admin'])
  // сначала узнаём путь файла: после обновления в строке уже null
  const { data: cur } = await supabase.from('homework_submissions').select('storage_path').eq('id', submissionId).maybeSingle()
  const { data: changed, error } = await supabase
    .from('homework_submissions')
    .update({ storage_path: null, file_name: null })
    .eq('id', submissionId)
    .select('id')
  if (error) failed(`/homework/${homeworkId}`, error.message)
  if (!changed?.length) failed(`/homework/${homeworkId}`, 'fb.not_applied') // работа уже оценена — файл остаётся
  if (cur?.storage_path) await supabase.storage.from('homework').remove([cur.storage_path])
  revalidatePath(`/homework/${homeworkId}`)
  done(`/homework/${homeworkId}`, 'fb.file_removed')
}

async function gradeSubmission(formData: FormData) {
  'use server'
  const submissionId = String(formData.get('submission_id') || '')
  const homeworkId = String(formData.get('homework_id') || '')
  const gradeRaw = String(formData.get('grade') || '').trim()
  const feedback = String(formData.get('feedback') || '').trim().slice(0, 1000)
  const alsoJournal = formData.get('also_journal') === 'on'
  if (!submissionId) return

  if (gradeRaw === '') return // пустое поле — не ноль
  const grade = Math.round(Number(gradeRaw))
  if (!Number.isFinite(grade) || grade < 0 || grade > 100) return

  const supabase = await createClient()
  // оценивает только преподаватель (своё задание) или админ — проверяем до базы
  const user = await requireActionRole(supabase, `/homework/${homeworkId}`, ['teacher', 'admin'])

  const { data: sub, error: subErr } = await supabase
    .from('homework_submissions')
    .update({ grade, feedback: feedback || null, status: 'graded', graded_at: new Date().toISOString() })
    .eq('id', submissionId)
    .select('student_id, homework_id')
    .maybeSingle()
  if (subErr) failed(`/homework/${homeworkId}`, subErr.message)
  if (!sub) failed(`/homework/${homeworkId}`, 'fb.not_applied')

  if (alsoJournal) {
    // предмет и группу берём из задания самой сдачи, а не из формы
    const { data: hw } = await supabase.from('homework').select('subject_id, group_id, due_at').eq('id', sub.homework_id).single()
    if (hw) {
      const { error: gErr } = await supabase.from('grades').upsert(
        {
          student_id: sub.student_id,
          subject_id: hw.subject_id,
          group_id: hw.group_id,
          teacher_id: user.id,
          // дата срока по Алматы (due_at хранится в UTC)
          lesson_date: new Date(hw.due_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }),
          kind: 'srs',
          value: grade,
        },
        { onConflict: 'student_id,subject_id,group_id,lesson_date' }
      )
      // оценка за работу уже сохранена; в журнал не попала — сообщаем, а не показываем «успех»
      if (gErr) failed(`/homework/${homeworkId}`, gErr.message)
    }
  }

  revalidatePath(`/homework/${homeworkId}`)
  revalidatePath('/homework')
  done(`/homework/${homeworkId}`, 'fb.graded')
}

export default async function HomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, lang } = await getI18n()
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (isNonAcademic(profile.role)) redirect('/dashboard') // вахта, библиотека, столовая, SMM — сюда не ходят

  const { data: hw } = await supabase
    .from('homework')
    .select('*, subjects(name), groups(name)')
    .eq('id', id)
    .maybeSingle()
  if (!hw) redirect('/homework')

  const subjectName = (Array.isArray(hw.subjects) ? hw.subjects[0] : hw.subjects)?.name ?? '—'
  const groupName = (Array.isArray(hw.groups) ? hw.groups[0] : hw.groups)?.name ?? '—'
  const isStaff = profile.role === 'admin' || hw.teacher_id === user.id
  const overdue = isOverdue(hw.due_at)

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8'

  const backLink = (
    <Link href="/homework" className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:underline">
      <ArrowLeft size={14} /> {t('th.54')}
    </Link>
  )

  const headerCard = (
    <div className="rounded-2xl border p-5" style={cardStyle}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h1 className="text-xl font-bold leading-snug sm:text-2xl" style={{ fontFamily: 'var(--font-display)' }}>
          {hw.title}
        </h1>
        {overdue && (
          <span
            className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
            style={{ background: 'var(--tint-red)', color: '#C41230' }}
          >
            {t('th.55')}
          </span>
        )}
      </div>
      <p className="text-sm text-gray-500">
        {t('hw.subj_group_due', { subject: subjectName, group: groupName, date: fmtDueShort(hw.due_at, lang) })}
      </p>
      {hw.description && <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700">{hw.description}</p>}
    </div>
  )

  // ===== ПРЕПОДАВАТЕЛЬ / АДМИН =====
  if (isStaff) {
    const { data: students } = await supabase
      .from('profiles')
      .select('id, full_name, email, avatar_url')
      .eq('role', 'student')
      .eq('group_id', hw.group_id)
      .order('full_name')

    const { data: submissions } = await supabase
      .from('homework_submissions')
      .select('*')
      .eq('homework_id', id)

    const subByStudent = new Map<string, (typeof submissions extends (infer T)[] | null ? T : never)>()
    for (const s of submissions ?? []) subByStudent.set(s.student_id, s)

    const withUrls = await Promise.all(
      (students ?? []).map(async (s) => {
        const sub = subByStudent.get(s.id)
        let url: string | null = null
        if (sub?.storage_path) {
          const { data } = await supabase.storage
            .from('homework')
            .createSignedUrl(sub.storage_path, 3600, { download: sub.file_name ?? undefined })
          url = data?.signedUrl ?? null
        }
        return { student: s, sub, url }
      })
    )

    const gradedCount = withUrls.filter((x) => x.sub?.status === 'graded').length

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {backLink}
          {headerCard}

          <h2 className="mb-3 mt-8 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
            {t('th.56', { gradedCount, length: withUrls.length })}
          </h2>

          <div className="flex flex-col gap-3">
            {withUrls.map(({ student, sub, url }) => {
              const name = student.full_name || student.email || '—'
              return (
                <div key={student.id} className="rounded-xl border p-4" style={cardStyle}>
                  <div className="mb-2 flex items-center gap-3">
                    <Avatar name={name} role="student" avatarUrl={student.avatar_url} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{name}</div>
                      <div className="text-xs text-gray-500">
                        {!sub
                          ? t('th.45')
                          : sub.status === 'graded'
                            ? t('th.57', { grade: sub.grade })
                            : t('th.58')}
                      </div>
                    </div>
                    {sub?.status === 'graded' && sub.grade !== null && (
                      <span
                        className="shrink-0 rounded-lg px-2.5 py-1 text-sm font-bold"
                        style={gradeStyle(sub.grade)}
                      >
                        {sub.grade}
                      </span>
                    )}
                  </div>

                  {sub?.answer_text && (
                    <p className="mb-2 whitespace-pre-wrap rounded-lg p-3 text-sm text-gray-700" style={{ background: 'var(--color-bg)' }}>
                      {sub.answer_text}
                    </p>
                  )}

                  {sub?.file_name && (
                    <div className="mb-2 flex items-center gap-2 text-sm">
                      <FileText size={14} style={{ color: 'var(--color-primary)' }} />
                      <span className="truncate">{sub.file_name}</span>
                      {url && (
                        <a href={url} className="ml-auto shrink-0" style={{ color: 'var(--color-primary)' }}>
                          <Download size={16} />
                        </a>
                      )}
                    </div>
                  )}

                  {sub && (
                    <form action={gradeSubmission} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="submission_id" value={sub.id} />
                      <input type="hidden" name="homework_id" value={id} />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          name="grade"
                          required
                          min={0}
                          max={100}
                          defaultValue={sub.grade ?? ''}
                          placeholder={t('grades.17')}
                          className={inputClass + ' min-h-[40px] !w-24'}
                          style={inputStyle}
                        />
                        <input
                          name="feedback"
                          defaultValue={sub.feedback ?? ''}
                          placeholder={t('msg.113')}
                          className={inputClass + ' min-h-[40px] flex-1'}
                          style={inputStyle}
                        />
                      </div>
                      <AiReviewButton submissionId={sub.id} hasText={!!sub.answer_text?.trim()} />
                      <label className="flex items-center gap-2 text-xs text-gray-500">
                        <input type="checkbox" name="also_journal" defaultChecked />
                        {t('th.59')}
                      </label>
                      <button type="submit" className={buttonClass + ' min-h-[40px] self-start'} style={buttonStyle}>
                        {sub.status === 'graded' ? t('th.60') : t('th.61')}
                      </button>
                    </form>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </AppShell>
    )
  }

  // ===== РОДИТЕЛЬ (только чтение) =====
  if (profile.role === 'parent') {
    if (!profile.child_id) redirect('/homework')
    const { data: sub } = await supabase
      .from('homework_submissions')
      .select('*')
      .eq('homework_id', id)
      .eq('student_id', profile.child_id)
      .maybeSingle()

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {backLink}
          {headerCard}
          <h2 className="mb-3 mt-8 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
            {t('th.62')}
          </h2>
          {!sub ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('th.63')}
            </div>
          ) : (
            <div className="rounded-xl border p-4" style={cardStyle}>
              {sub.answer_text && <p className="whitespace-pre-wrap text-sm text-gray-700">{sub.answer_text}</p>}
              {sub.file_name && (
                <div className="mt-2 flex items-center gap-2 text-sm">
                  <FileText size={14} style={{ color: 'var(--color-primary)' }} />
                  {sub.file_name}
                </div>
              )}
              {sub.status === 'graded' && sub.grade !== null && (
                <div className="mt-3 flex items-center gap-3 rounded-lg p-3" style={{ background: 'var(--tint-green)' }}>
                  <span className="rounded-lg px-2.5 py-1 text-lg font-bold" style={gradeStyle(sub.grade)}>
                    {sub.grade}
                  </span>
                  {sub.feedback && <p className="text-sm text-gray-700">{sub.feedback}</p>}
                  {profile.role === 'parent' && <span className="ml-auto"><AskGradeLink submissionId={sub.id} /></span>}
                </div>
              )}
            </div>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== СТУДЕНТ =====
  const { data: mySub } = await supabase
    .from('homework_submissions')
    .select('*')
    .eq('homework_id', id)
    .eq('student_id', user.id)
    .maybeSingle()

  let fileUrl: string | null = null
  if (mySub?.storage_path) {
    const { data } = await supabase.storage
      .from('homework')
      .createSignedUrl(mySub.storage_path, 3600, { download: mySub.file_name ?? undefined })
    fileUrl = data?.signedUrl ?? null
  }

  const locked = mySub?.status === 'graded'

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {backLink}
        {headerCard}

        {locked ? (
          <div className="mt-6 rounded-xl border p-5" style={cardStyle}>
            <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
              {t('th.64')}
            </h2>
            {mySub?.answer_text && <p className="mb-3 whitespace-pre-wrap text-sm text-gray-700">{mySub.answer_text}</p>}
            {mySub?.file_name && (
              <div className="mb-3 flex items-center gap-2 text-sm">
                <FileText size={14} style={{ color: 'var(--color-primary)' }} />
                {mySub.file_name}
                {fileUrl && (
                  <a href={fileUrl} className="ml-auto" style={{ color: 'var(--color-primary)' }}>
                    <Download size={16} />
                  </a>
                )}
              </div>
            )}
            <div className="flex items-center gap-3 rounded-lg p-3" style={{ background: 'var(--tint-green)' }}>
              <span className="rounded-lg px-2.5 py-1 text-lg font-bold" style={gradeStyle(mySub!.grade!)}>
                {mySub!.grade}
              </span>
              {mySub?.feedback && <p className="text-sm text-gray-700">{mySub.feedback}</p>}
              {mySub && <span className="ml-auto"><AskGradeLink submissionId={mySub.id} /></span>}
            </div>
          </div>
        ) : (
          <>
            <form action={submitAnswer} className="mt-6 flex flex-col gap-3 rounded-xl border p-5" style={cardStyle}>
              <input type="hidden" name="homework_id" value={id} />
              <label className="text-sm font-medium">{t('th.65')}</label>
              <textarea
                name="answer_text"
                rows={5}
                maxLength={4000}
                defaultValue={mySub?.answer_text ?? ''}
                placeholder={t('th.66')}
                className={inputClass}
                style={inputStyle}
              />
              <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
                {mySub ? t('th.67') : t('th.68')}
              </button>
            </form>

            {mySub && (
              <div className="mt-3 rounded-xl border p-4" style={cardStyle}>
                {mySub.file_name ? (
                  <div className="flex items-center gap-2 text-sm">
                    <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                    <span className="min-w-0 flex-1 truncate">{mySub.file_name}</span>
                    {fileUrl && (
                      <a href={fileUrl} style={{ color: 'var(--color-primary)' }}>
                        <Download size={16} />
                      </a>
                    )}
                    <form action={removeFile}>
                      <input type="hidden" name="submission_id" value={mySub.id} />
                      <input type="hidden" name="homework_id" value={id} />
                      <button type="submit" aria-label={t('th.34')} className="p-1 text-gray-400 hover:text-red-600">
                        <Trash2 size={16} />
                      </button>
                    </form>
                  </div>
                ) : (
                  <HomeworkFileUpload homeworkId={id} studentId={user.id} submissionId={mySub.id} />
                )}
              </div>
            )}

            {mySub?.submitted_at && (
              <p className="mt-2 text-xs text-gray-500">{t('hw.submitted_on', { date: fmtDueShort(mySub.submitted_at, lang) })}</p>
            )}
          </>
        )}
      </div>
    </AppShell>
  )
}
