import { done, failed, applied } from '@/lib/feedback'
import { requireActionRole } from '@/lib/actionRole'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDateTime, fmtTime, minutesBetween, fmtDuration } from '@/lib/guardTime'
import { ClipboardList, AlertTriangle } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

async function startShift() {
  'use server'
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/guard/shift', ['guard', 'admin'])
  const { error } = await supabase.from('shifts').insert({ guard_id: user.id })
  if (error) failed('/guard/shift', error.message)
  revalidatePath('/guard/shift')
  done('/guard/shift', 'fb.shift_started')
}

async function saveNotes(formData: FormData) {
  'use server'
  const id = String(formData.get('shift_id') || '')
  const notes = String(formData.get('notes') || '')
  if (!id) return
  const supabase = await createClient()
  await requireActionRole(supabase, '/guard/shift', ['guard', 'admin'])
  applied('/guard/shift', await supabase.from('shifts').update({ notes }).eq('id', id).select('id'))
  revalidatePath('/guard/shift')
  done('/guard/shift', 'fb.saved')
}

async function endShift(formData: FormData) {
  'use server'
  const id = String(formData.get('shift_id') || '')
  const notes = String(formData.get('notes') || '')
  if (!id) return
  const supabase = await createClient()
  await requireActionRole(supabase, '/guard/shift', ['guard', 'admin'])
  const { data: ended, error } = await supabase
    .from('shifts')
    .update({ notes, ended_at: new Date().toISOString() })
    .eq('id', id)
    .is('ended_at', null)
    .select('id')
  if (error) failed('/guard/shift', error.message)
  if (!ended?.length) failed('/guard/shift', 'fb.shift_stale')
  revalidatePath('/guard/shift')
  done('/guard/shift', 'fb.shift_ended')
}

export default async function GuardShiftPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'guard' && profile.role !== 'admin') redirect('/dashboard')

  const isGuard = profile.role === 'guard'

  const [historyRes, openKeysRes, keysRes] = await Promise.all([
    supabase.from('shifts').select('*').order('started_at', { ascending: false }).limit(15),
    supabase.from('key_logs').select('*').is('returned_at', null),
    supabase.from('keys').select('id, room'),
  ])

  const history = historyRes.data ?? []
  const openKeyLogs = openKeysRes.data ?? []
  const roomById = new Map<string, string>()
  for (const k of keysRes.data ?? []) roomById.set(k.id, k.room)

  const currentShift = history.find((s) => s.guard_id === user.id && !s.ended_at) || null

  const guardIds = Array.from(new Set(history.map((s) => s.guard_id)))
  const namesRes = guardIds.length
    ? await supabase.from('profiles').select('id, full_name, email').in('id', guardIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] }
  const nameById = new Map<string, string>()
  for (const p of namesRes.data ?? []) nameById.set(p.id, p.full_name || p.email || '—')

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-5 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
          >
            <ClipboardList size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {isGuard ? t('th.70') : t('th.71')}
            </h1>
            <p className="text-sm text-gray-500">
              {isGuard ? t('th.72') : t('th.73')}
            </p>
          </div>
        </div>

        {isGuard && (
          <div className="mb-8 overflow-hidden rounded-2xl border" style={cardStyle}>
            {currentShift ? (
              <>
                <div
                  className="p-5 text-white"
                  style={{ background: 'linear-gradient(135deg, #C41230 0%, #8F0D22 100%)' }}
                >
                  <div className="flex items-center gap-2 text-sm font-medium opacity-95">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-300 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-300" />
                    </span>
                    {t('th.74')}
                  </div>
                  <div className="mt-2 text-3xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
                    {fmtDuration(minutesBetween(currentShift.started_at), lang)}
                  </div>
                  <div className="mt-1 text-sm opacity-80">{t('gd.started_at', { time: fmtTime(currentShift.started_at, lang) })}</div>
                </div>

                <form className="p-5">
                  <input type="hidden" name="shift_id" value={currentShift.id} />

                  {openKeyLogs.length > 0 && (
                    <Link
                      href="/guard/keys"
                      className="mb-4 flex items-start gap-2 rounded-lg p-3 text-sm"
                      style={{ background: 'var(--tint-amber)', color: '#92400E' }}
                    >
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                      <span>
                        {t('gd.keys_open', { n: openKeyLogs.length })}{' '}
                        {openKeyLogs
                          .map((l) => `${roomById.get(l.key_id) || '?'} — ${l.taken_by_name}`)
                          .join('; ')}
                      </span>
                    </Link>
                  )}

                  <label className="mb-1 block text-sm font-medium">{t('th.75')}</label>
                  <textarea
                    name="notes"
                    rows={5}
                    defaultValue={currentShift.notes || ''}
                    placeholder={t('th.76')}
                    className={inputClass}
                    style={inputStyle}
                  />

                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="submit"
                      formAction={saveNotes}
                      className="min-h-[44px] flex-1 rounded-lg border px-4 text-sm font-medium"
                      style={{ borderColor: 'var(--color-border)' }}
                    >
                      {t('th.77')}
                    </button>
                    <button
                      type="submit"
                      formAction={endShift}
                      className={buttonClass + ' min-h-[44px] flex-1'}
                      style={buttonStyle}
                    >
                      {t('th.78')}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <div className="p-5 text-white" style={{ background: '#1A1A1A' }}>
                  <div className="flex items-center gap-2 text-sm font-medium opacity-90">
                    <span className="h-2.5 w-2.5 rounded-full bg-gray-500" />
                    {t('th.79')}
                  </div>
                  <div className="mt-2 text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
                    {t('th.80')}
                  </div>
                </div>
                <form action={startShift} className="p-5">
                  <p className="mb-4 text-sm text-gray-500">
                    {t('th.81')}
                  </p>
                  <button type="submit" className={buttonClass + ' min-h-[44px] w-full'} style={buttonStyle}>
                    {t('th.82')}
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
          {t('th.83')}
        </h2>
        <div className="flex flex-col gap-3">
          {history.length === 0 && (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              {t('th.84')}
            </div>
          )}
          {history.map((s) => {
            const name = nameById.get(s.guard_id) || '—'
            return (
              <div key={s.id} className="rounded-xl border p-4" style={cardStyle}>
                <div className="flex items-center gap-3">
                  <Avatar name={name} role="guard" avatarUrl={null} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{name}</div>
                    <div className="text-xs text-gray-500">
                      {fmtDateTime(s.started_at, lang)} → {s.ended_at ? fmtDateTime(s.ended_at, lang) : t('th.85')}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                    style={
                      s.ended_at
                        ? { background: 'var(--tint-neutral)', color: '#57534E' }
                        : { background: 'var(--tint-green)', color: '#15803D' }
                    }
                  >
                    {s.ended_at ? fmtDuration(minutesBetween(s.started_at, s.ended_at), lang) : t('th.85')}
                  </span>
                </div>
                {s.notes && (
                  <p
                    className="mt-3 whitespace-pre-wrap rounded-lg p-3 text-sm text-gray-700"
                    style={{ background: 'var(--color-bg)' }}
                  >
                    {s.notes}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </AppShell>
  )
}
