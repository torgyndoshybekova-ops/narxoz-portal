import { done, applied } from '@/lib/feedback'
import { requireActionRole } from '@/lib/actionRole'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { fmtDateTime, fmtTime, minutesBetween, fmtDuration } from '@/lib/guardTime'
import { Key, Plus, Clock } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'

async function addKey(formData: FormData) {
  'use server'
  const room = String(formData.get('room') || '').trim()
  if (!room) return
  const supabase = await createClient()
  await requireActionRole(supabase, '/guard/keys', ['guard', 'admin'])
  applied('/guard/keys', await supabase.from('keys').insert({ room }).select('id'))
  revalidatePath('/guard/keys')
  done('/guard/keys', 'fb.added')
}

async function issueKey(formData: FormData) {
  'use server'
  const keyId = String(formData.get('key_id') || '')
  const name = String(formData.get('taken_by_name') || '').trim()
  if (!keyId || !name) return
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/guard/keys', ['guard', 'admin'])

  const { data: teachers } = await supabase.from('profiles').select('id, full_name').eq('role', 'teacher')
  const match = teachers?.find((t) => (t.full_name || '').trim().toLowerCase() === name.toLowerCase())

  applied('/guard/keys', await supabase.from('key_logs').insert({
    key_id: keyId,
    taken_by: match?.id ?? null,
    taken_by_name: name,
    guard_id: user.id,
  }).select('id'))
  revalidatePath('/guard/keys')
  done('/guard/keys', 'fb.key_issued')
}

async function returnKey(formData: FormData) {
  'use server'
  const logId = String(formData.get('log_id') || '')
  if (!logId) return
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/guard/keys', ['guard', 'admin'])

  applied('/guard/keys', await supabase
    .from('key_logs')
    .update({ returned_at: new Date().toISOString(), returned_guard_id: user.id })
    .eq('id', logId)
    .is('returned_at', null)
    .select('id'), 'fb.key_stale')
  revalidatePath('/guard/keys')
  done('/guard/keys', 'fb.key_returned')
}

export default async function GuardKeysPage() {
  const { t, lang } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role !== 'guard' && profile.role !== 'admin') redirect('/dashboard')

  const [keysRes, openRes, recentRes, teachersRes] = await Promise.all([
    supabase.from('keys').select('*').order('room'),
    supabase.from('key_logs').select('*').is('returned_at', null),
    supabase.from('key_logs').select('*').order('issued_at', { ascending: false }).limit(20),
    supabase.from('profiles').select('full_name').eq('role', 'teacher').order('full_name'),
  ])

  const keys = keysRes.data ?? []
  const openLogs = openRes.data ?? []
  const recent = recentRes.data ?? []
  const teachers = teachersRes.data ?? []

  const openByKey = new Map<string, (typeof openLogs)[number]>()
  for (const l of openLogs) openByKey.set(l.key_id, l)
  const roomById = new Map<string, string>()
  for (const k of keys) roomById.set(k.id, k.room)

  const sortedKeys = [...keys].sort(
    (a, b) =>
      Number(openByKey.has(b.id)) - Number(openByKey.has(a.id)) ||
      String(a.room).localeCompare(String(b.room), 'ru', { numeric: true })
  )

  const outCount = openLogs.length
  const inCount = Math.max(0, keys.length - outCount)

  const stats = [
    { label: t('th.86'), value: keys.length, color: 'var(--color-ink)' },
    { label: t('th.87'), value: inCount, color: '#15803D' },
    { label: t('th.88'), value: outCount, color: '#C41230' },
  ]

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-5 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: 'var(--tint-red)', color: 'var(--color-primary)' }}
          >
            <Key size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {t('th.89')}
            </h1>
            <p className="text-sm text-gray-500">{t('th.90')}</p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border px-3 py-3 text-center" style={cardStyle}>
              <div className="text-2xl font-bold" style={{ fontFamily: 'var(--font-display)', color: s.color }}>
                {s.value}
              </div>
              <div className="text-xs text-gray-500">{s.label}</div>
            </div>
          ))}
        </div>

        <datalist id="teachers-list">
          {teachers.map((t, i) => (
            <option key={i} value={t.full_name || ''} />
          ))}
        </datalist>

        {sortedKeys.length === 0 ? (
          <div className="mb-6 rounded-xl border p-8 text-center text-sm text-gray-500" style={cardStyle}>
            {t('th.91')}
          </div>
        ) : (
          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            {sortedKeys.map((k) => {
              const log = openByKey.get(k.id)
              const mins = log ? minutesBetween(log.issued_at) : 0
              const long = mins >= 180
              return (
                <div key={k.id} className="relative overflow-hidden rounded-xl border p-4 pl-5" style={cardStyle}>
                  <span
                    className="absolute inset-y-0 left-0 w-1.5"
                    style={{ background: log ? '#C41230' : '#15803D' }}
                  />
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)' }}>
                      {k.room}
                    </div>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
                      style={log ? { background: 'var(--tint-red)', color: '#C41230' } : { background: 'var(--tint-green)', color: '#15803D' }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: log ? '#C41230' : '#15803D' }}
                      />
                      {log ? t('th.92') : t('th.87')}
                    </span>
                  </div>

                  {log ? (
                    <form action={returnKey}>
                      <input type="hidden" name="log_id" value={log.id} />
                      <div className="mb-3 flex items-center gap-3">
                        <Avatar name={log.taken_by_name} role="teacher" avatarUrl={null} size={36} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{log.taken_by_name}</div>
                          <div
                            className="flex items-center gap-1 text-xs"
                            style={{ color: long ? '#B45309' : '#6B7280' }}
                          >
                            <Clock size={12} />
                            {t('gd.since', { time: fmtTime(log.issued_at, lang), dur: fmtDuration(mins, lang) })}
                          </div>
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="min-h-[44px] w-full rounded-lg px-4 text-sm font-medium text-white transition-opacity hover:opacity-90"
                        style={{ background: '#15803D' }}
                      >
                        {t('th.93')}
                      </button>
                    </form>
                  ) : (
                    <form action={issueKey} className="flex flex-col gap-2">
                      <input type="hidden" name="key_id" value={k.id} />
                      <input
                        name="taken_by_name"
                        list="teachers-list"
                        required
                        placeholder={t('th.94')}
                        className={inputClass + ' min-h-[44px]'}
                        style={inputStyle}
                      />
                      <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>
                        {t('th.95')}
                      </button>
                    </form>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <details className="mb-8 rounded-xl border" style={cardStyle}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <Plus size={16} style={{ color: 'var(--color-primary)' }} />
            {t('th.96')}
          </summary>
          <form action={addKey} className="flex gap-2 border-t p-4" style={{ borderColor: 'var(--color-border)' }}>
            <input
              name="room"
              required
              placeholder={t('th.97')}
              className={inputClass + ' min-h-[44px]'}
              style={inputStyle}
            />
            <button type="submit" className={buttonClass + ' min-h-[44px] whitespace-nowrap'} style={buttonStyle}>
              {t('msg.56')}
            </button>
          </form>
        </details>

        <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
          {t('grades.20')}
        </h2>
        <div className="overflow-hidden rounded-xl border" style={cardStyle}>
          {recent.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-gray-500">{t('th.98')}</p>
          ) : (
            <ul>
              {recent.map((l, i) => (
                <li
                  key={l.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                  style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {roomById.get(l.key_id) || '—'} · {l.taken_by_name}
                    </div>
                    <div className="text-xs text-gray-500">
                      {fmtDateTime(l.issued_at, lang)}
                      {l.returned_at ? ` → ${fmtTime(l.returned_at, lang)}` : ''}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                    style={
                      l.returned_at
                        ? { background: 'var(--tint-green)', color: '#15803D' }
                        : { background: 'var(--tint-red)', color: '#C41230' }
                    }
                  >
                    {l.returned_at ? t('th.99') : t('th.92')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </AppShell>
  )
}
