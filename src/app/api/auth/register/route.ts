import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getI18n } from '@/lib/i18n/server'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

export async function POST(request: Request) {
  const { t } = await getI18n()
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail(t('regapi.bad'))
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
  const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : ''

  if (!email || !password || !fullName || !inviteCode) return fail(t('regapi.fill'))
  if (!EMAIL_RE.test(email)) return fail(t('regapi.email'))
  if (password.length < MIN_PASSWORD_LENGTH) {
    return fail(t('regapi.pass', { n: MIN_PASSWORD_LENGTH }))
  }
  if (fullName.length < 2 || fullName.length > 100) return fail(t('regapi.name'))

  const supabase = createAdminClient()

  // Атомарно занимаем код: условный UPDATE сработает только для одного запроса
  const nowISO = new Date().toISOString()
  const { data: invite, error: claimError } = await supabase
    .from('invite_codes')
    .update({ used_at: nowISO })
    .eq('code', inviteCode)
    .is('used_by', null)
    .is('used_at', null)
    .or(`expires_at.is.null,expires_at.gt.${nowISO}`)
    .select('*')
    .maybeSingle()

  if (claimError || !invite) {
    return fail(t('regapi.code'))
  }

  const { data: userData, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    // роль, группа и ребёнок — в app_metadata: только их читает триггер handle_new_user
    app_metadata: {
      role: invite.role,
      group_id: invite.group_id,
      child_id: invite.student_id,
    },
    user_metadata: {
      full_name: fullName,
    },
  })

  if (createError || !userData.user) {
    // Откат: освобождаем код
    await supabase.from('invite_codes').update({ used_at: null }).eq('id', invite.id)
    return fail(createError?.message || t('regapi.create'))
  }

  // Подстраховка: Supabase записывает app_metadata уже после создания строки, поэтому
  // проставляем роль, группу и ребёнка в профиль явно (ключ service_role, проверенный код приглашения).
  const staff = !['student', 'parent'].includes(invite.role)
  await supabase
    .from('profiles')
    .update({
      role: invite.role,
      group_id: invite.group_id ?? null,
      child_id: invite.student_id ?? null,
      ...(staff ? { email } : {}),
    })
    .eq('id', userData.user.id)

  await supabase.from('invite_codes').update({ used_by: userData.user.id }).eq('id', invite.id)

  return NextResponse.json({ success: true })
}
