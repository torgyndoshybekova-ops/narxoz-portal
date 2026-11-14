import { revalidatePath } from 'next/cache'
import { adminOnly } from '@/lib/adminOnly'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { done, failed } from '@/lib/feedback'
import { cardStyle, inputClass, inputStyle } from '@/components/adminStyles'
import { PageIntro, ROLE_TONE } from '@/components/adminUi'
import { ShieldCheck, ShieldOff, Lock, Search, RotateCcw, Ban, X, Plus } from 'lucide-react'
import { getI18n } from '@/lib/i18n/server'
import StepUpForm from '@/components/StepUpForm'

// роли, где 2FA обязательна (как mfa_required_role в базе)
const MFA_ROLES = ['admin', 'director', 'deputy', 'educator', 'registrar', 'nurse', 'psychologist', 'social_ped']

type Row = { id: string; full_name: string | null; email: string | null; role: string; by_role: boolean; forced: boolean; enabled: boolean }

const BACK = '/admin/security'

// обязательна / по желанию — решает администратор; для обязательных по роли изменить нельзя (проверяет база)
async function setForced(formData: FormData) {
  'use server'
  await adminOnly()
  const id = String(formData.get('id') || '')
  const forced = formData.get('forced') === '1'
  const supabase = await createClient()
  const { error } = await supabase.rpc('admin_set_mfa_forced', { p_user: id, p_forced: forced })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, forced ? 'fb.mfa_forced_on' : 'fb.mfa_forced_off', `u-${id}`)
}

// удалить второй фактор: «отключить» (по желанию) или «сбросить» (потерян телефон, при входе настроит заново)
async function removeFactors(formData: FormData) {
  'use server'
  await adminOnly()
  const id = String(formData.get('id') || '')
  const mode = formData.get('mode') === 'reset' ? 'reset' : 'off'
  const supabase = await createClient()
  // второй фактор удаляется сервисным ключом, поэтому свежий код проверяем здесь явно (через базу)
  const { error: stepUp } = await supabase.rpc('require_recent_mfa')
  if (stepUp) failed(BACK, stepUp.message)
  // ищем человека напрямую (список admin_mfa_users ограничен 300 строками)
  const { data: who } = await supabase.from('profiles').select('id, role, mfa_forced').eq('id', id).maybeSingle()
  if (!who) failed(BACK, 'fb.mfa_no_user')
  const row = { by_role: MFA_ROLES.includes(who.role), forced: !!who.mfa_forced }
  // отключить совсем можно только там, где 2FA не обязательна по роли
  if (mode === 'off' && row.by_role) failed(BACK, 'fb.mfa_role_locked')
  const admin = createAdminClient()
  const { data: f, error } = await admin.auth.admin.mfa.listFactors({ userId: id })
  if (error) failed(BACK, error.message)
  if (!f?.factors?.length) failed(BACK, 'fb.mfa_none')
  for (const x of f.factors) {
    const { error: e } = await admin.auth.admin.mfa.deleteFactor({ userId: id, id: x.id })
    if (e) failed(BACK, e.message)
  }
  // бот Telegram работает сервисным ключом мимо 2FA — после сброса факторов чат надо привязать заново
  await admin.from('telegram_links').delete().eq('user_id', id)
  if (mode === 'off' && row.forced) {
    const { error: e } = await supabase.rpc('admin_set_mfa_forced', { p_user: id, p_forced: false })
    if (e) failed(BACK, e.message)
  }
  await admin.from('notifications').insert({
    user_id: id,
    title: mode === 'reset' ? 'Двухфакторная защита сброшена' : 'Двухфакторная защита отключена',
    message: mode === 'reset'
      ? 'Администратор сбросил второй фактор. При следующем входе настройте приложение-аутентификатор заново.'
      : 'Администратор отключил вход с кодом для вашего аккаунта. Включить его снова можно в профиле.',
    link: '/profile#security',
  })
  revalidatePath(BACK)
  done(BACK, mode === 'reset' ? 'fb.mfa_reset' : 'fb.mfa_off', `u-${id}`)
}

// фильтр имён: список слов хранится в БД (banned_words), проверяет триггер profiles_name_guard
const KINDS = ['root', 'word', 'reserved'] as const

async function addWord(formData: FormData) {
  'use server'
  await adminOnly()
  const word = String(formData.get('word') || '').trim().toLowerCase().replace(/ё/g, 'е')
  const kind = String(formData.get('kind') || 'root')
  if (word.length < 2 || word.length > 40 || !(KINDS as readonly string[]).includes(kind)) failed(BACK + '#names', 'fb.nm_word_bad')
  const supabase = await createClient()
  const { error } = await supabase.from('banned_words').upsert({ word, kind })
  if (error) failed(BACK + '#names', error.message)
  revalidatePath(BACK)
  done(BACK + '#names', 'fb.saved', 'names')
}

async function removeWord(formData: FormData) {
  'use server'
  await adminOnly()
  const supabase = await createClient()
  const { error } = await supabase.from('banned_words').delete().eq('word', String(formData.get('word') || ''))
  if (error) failed(BACK + '#names', error.message)
  revalidatePath(BACK)
  done(BACK + '#names', 'fb.deleted', 'names')
}

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ q?: string; nt?: string }> }) {
  await adminOnly()
  const { t } = await getI18n()
  const { q = '', nt = '' } = await searchParams
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_mfa_users', { p_search: q.trim().slice(0, 60) || null })
  const { data: words } = await supabase.from('banned_words').select('word, kind').order('word')
  const testName = nt.trim().slice(0, 100)
  // проверяем как обычного пользователя (служебные имена тоже считаются)
  const { data: verdict } = testName ? await supabase.rpc('name_problem', { p_name: testName, p_reserved: true }) : { data: null }
  const needle = q.trim().toLowerCase()
  const rows = ((data || []) as Row[]).filter(
    (r) => !needle || (r.full_name || '').toLowerCase().includes(needle) || (r.email || '').toLowerCase().includes(needle),
  )
  const tone = ROLE_TONE(t)
  const on = rows.filter((r) => r.enabled).length
  const btn = 'inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-3 text-xs font-medium'

  return (
    <div className="space-y-4">
      <PageIntro icon={ShieldCheck} title={t('mfa.adm_title')} hint={t('mfa.adm_hint')} />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full px-2.5 py-1 font-medium" style={{ background: 'var(--tint-green)', color: '#15803D' }}>{t('mfa.adm_on_n', { n: on })}</span>
        <span className="rounded-full px-2.5 py-1 font-medium" style={{ background: 'var(--tint-neutral)' }}>{t('mfa.adm_off_n', { n: rows.length - on })}</span>
      </div>

      <form className="flex gap-2" action={BACK}>
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input name="q" defaultValue={q} placeholder={t('mfa.adm_search')} className={`${inputClass} pl-9`} style={inputStyle} />
        </div>
        <button className="rounded-md border px-4 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>{t('mfa.adm_find')}</button>
      </form>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">{error.message}</p>}

      <div className="overflow-hidden rounded-xl border" style={cardStyle}>
        {rows.length === 0 && <p className="p-6 text-center text-sm text-gray-400">{t('mfa.adm_empty')}</p>}
        {rows.map((r) => {
          const rt = tone[r.role] ?? { label: r.role, bg: 'var(--tint-neutral)', fg: 'var(--color-ink)' }
          const required = r.by_role || r.forced
          return (
            <div key={r.id} id={`u-${r.id}`} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md" style={r.enabled ? { background: '#16803D', color: '#fff' } : { background: 'var(--color-bg)', color: '#9CA3AF' }}>
                {r.enabled ? <ShieldCheck size={17} /> : <ShieldOff size={17} />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.full_name || r.email}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: rt.bg, color: rt.fg }}>{rt.label}</span>
                  <span className="rounded-full px-2 py-0.5 font-medium" style={required ? { background: 'var(--tint-red)', color: 'var(--color-primary)' } : { background: 'var(--tint-neutral)' }}>
                    {r.by_role ? t('mfa.adm_req_role') : r.forced ? t('mfa.adm_req_admin') : t('mfa.adm_optional')}
                  </span>
                  <span className="text-gray-500">{r.enabled ? t('mfa.adm_enabled') : t('mfa.adm_not_set')}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.by_role ? (
                  <span className={`${btn} cursor-default text-gray-400`} style={{ borderColor: 'var(--color-border)' }} title={t('mfa.adm_locked_hint')}>
                    <Lock size={13} /> {t('mfa.adm_locked')}
                  </span>
                ) : (
                  <StepUpForm action={setForced} skipIf={{ field: 'forced', values: ['1'] }}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="forced" value={r.forced ? '0' : '1'} />
                    <button className={btn} style={r.forced ? { borderColor: 'var(--color-border)' } : { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}>
                      {r.forced ? t('mfa.adm_make_optional') : t('mfa.adm_make_required')}
                    </button>
                  </StepUpForm>
                )}
                {r.enabled && (
                  <StepUpForm action={removeFactors}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="mode" value={r.by_role ? 'reset' : 'off'} />
                    <button className={btn} style={{ borderColor: 'var(--color-border)' }} title={r.by_role ? t('mfa.reset_hint') : undefined}>
                      {r.by_role ? <><RotateCcw size={13} /> {t('mfa.adm_reset')}</> : <><ShieldOff size={13} /> {t('mfa.adm_disable')}</>}
                    </button>
                  </StepUpForm>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-gray-500">{t('mfa.adm_note')}</p>

      <details id="names" className="rounded-xl border p-4" style={cardStyle}>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
          <Ban size={16} style={{ color: 'var(--color-primary)' }} /> {t('nm.title')}
          <span className="ml-auto text-xs font-normal text-gray-500">{t('nm.count', { n: words?.length ?? 0 })}</span>
        </summary>
        <p className="mt-2 text-xs text-gray-500">{t('nm.hint')}</p>

        <form className="mt-3 flex gap-2" action={BACK + '#names'}>
          <input name="nt" defaultValue={testName} placeholder={t('nm.test_ph')} className={`${inputClass} min-w-0 flex-1`} style={inputStyle} maxLength={100} />
          <button className="rounded-md border px-4 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>{t('nm.test')}</button>
        </form>
        {testName && (
          <p className="mt-2 rounded-md px-3 py-2 text-sm" style={verdict ? { background: 'var(--tint-red)', color: 'var(--color-primary)' } : { background: 'var(--tint-green)', color: '#15803D' }}>
            «{testName}» — {verdict ? t(`nm.v_${verdict as 'bad' | 'chars' | 'reserved'}`) : t('nm.v_ok')}
          </p>
        )}

        <form action={addWord} className="mt-4 flex flex-wrap gap-2">
          <input name="word" required minLength={2} maxLength={40} placeholder={t('nm.word_ph')} className={`${inputClass} min-w-0 flex-1`} style={inputStyle} />
          <select name="kind" className={inputClass} style={{ ...inputStyle, width: 'auto' }} defaultValue="root">
            {KINDS.map((k) => <option key={k} value={k}>{t(`nm.k_${k}`)}</option>)}
          </select>
          <button className="inline-flex items-center gap-1.5 rounded-md px-4 text-sm font-medium text-white" style={{ background: 'var(--color-primary)' }}>
            <Plus size={14} /> {t('nm.add')}
          </button>
        </form>

        {KINDS.map((k) => {
          const list = (words || []).filter((w) => w.kind === k)
          if (!list.length) return null
          return (
            <div key={k} className="mt-4">
              <p className="mb-1.5 text-xs font-medium text-gray-500">{t(`nm.k_${k}`)}</p>
              <div className="flex flex-wrap gap-1.5">
                {list.map((w) => (
                  <form key={w.word} action={removeWord} className="inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-xs" style={{ borderColor: 'var(--color-border)' }}>
                    <input type="hidden" name="word" value={w.word} />
                    {w.word}
                    <button className="rounded-full p-0.5 text-gray-400 hover:text-red-600" aria-label={t('nm.remove')} title={t('nm.remove')}><X size={12} /></button>
                  </form>
                ))}
              </div>
            </div>
          )
        })}
      </details>
    </div>
  )
}
