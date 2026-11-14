import { sameSite, crossSiteResponse } from '@/lib/sameSite'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getI18n } from '@/lib/i18n/server'
import { attemptState, clientIp, logAttempt, type AttemptState } from '@/lib/authGuard'
import { verifyHuman, botIdBlocked, type HumanProof } from '@/lib/human'
import { passwordProblem, MIN_PASSWORD } from '@/lib/password'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

// Защита от перебора кодов приглашения: не больше 10 попыток за 10 минут с одного адреса.
// Попытки хранятся в базе (auth_attempts), поэтому лимит общий для всех копий сервера и не сбрасывается.

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSiteResponse() // только с нашего сайта
  const { t } = await getI18n()
  const ip = clientIp(request)
  let st: AttemptState
  try {
    st = await attemptState('register', 'ip', ip)
  } catch {
    return fail(t('lg.busy'), 503)
  }
  // считаются только неудачные попытки (неверный код): группа за одним Wi-Fi регистрируется спокойно.
  // Если адрес неизвестен (lan.sh без Caddy), все попытки попадают в одну общую «корзину» с запасом побольше —
  // перебор кодов приглашения всё равно ограничен.
  // без адреса база делит общий счёт на 4 — один порог для обоих случаев
  if (st.ip_count >= 15) return fail(t('regapi.many'), 429)
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail(t('regapi.bad'))
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : ''
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
  const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : ''

  if (!email || !password || !fullName || !inviteCode) return fail(t('regapi.fill'))
  // невидимая проверка «не бот» — до проверки кода приглашения
  if (!(await verifyHuman(body.human as HumanProof)).ok || (await botIdBlocked())) return fail(t('lg.bot'), 403)
  if (!EMAIL_RE.test(email)) return fail(t('regapi.email'))
  const pw = passwordProblem(password)
  if (pw === 'short') return fail(t('regapi.pass', { n: MIN_PASSWORD }))
  if (pw === 'weak') return fail(t('pw.weak'))
  if (fullName.length < 2 || fullName.length > 100) return fail(t('regapi.name'))

  const supabase = createAdminClient()

  // мат, служебные имена («Администратор»), цифры и значки — та же проверка, что в триггере БД
  const { data: nameIssue, error: nameErr } = await supabase.rpc('name_problem', { p_name: fullName, p_reserved: true })
  if (nameErr) return fail(t('regapi.create_or_exists'), 503) // проверка не прошла — не регистрируем
  if (nameIssue) return fail(t(`nm.v_${nameIssue as 'bad' | 'chars' | 'reserved'}`))

  // Атомарно занимаем код: условный UPDATE сработает только для одного запроса
  const nowISO = new Date().toISOString()
  const { data: invite, error: claimError } = await supabase
    .from('invite_codes')
    .update({ used_at: nowISO })
    .eq('code', inviteCode)
    .is('used_by', null)
    // свободен (или «завис» больше 10 минут назад без созданного пользователя) и не истёк
    .or(`and(or(used_at.is.null,used_at.lt.${new Date(Date.now() - 10 * 60_000).toISOString()}),or(expires_at.is.null,expires_at.gt.${nowISO}))`)
    .select('*')
    .maybeSingle()

  if (claimError || !invite) {
    await logAttempt('register', 'ip', ip, false)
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
    // Занята ли почта, не сообщаем (иначе с одним кодом можно проверять чужие адреса) — общий ответ,
    // и такая попытка считается неудачной (лимит выше).
    await logAttempt('register', 'ip', ip, false)
    if (!/already|registered|exists/i.test(createError?.message || '')) console.error('[register]', createError?.message)
    return fail(t('regapi.create_or_exists'))
  }

  // Подстраховка: Supabase записывает app_metadata уже после создания строки, поэтому
  // проставляем роль, группу и ребёнка в профиль явно (ключ service_role, проверенный код приглашения).
  const staff = !['student', 'parent'].includes(invite.role)
  const { error: profErr } = await supabase
    .from('profiles')
    .update({
      role: invite.role,
      group_id: invite.group_id ?? null,
      child_id: invite.student_id ?? null,
      ...(staff ? { email } : {}),
    })
    .eq('id', userData.user.id)
  // роль всё равно ставит триггер по app_metadata, но сбой не должен пройти незаметно
  if (profErr) console.error('[register] profile', profErr.message)

  // код помечаем использованным обязательно: иначе через 10 минут он снова стал бы «свободным»
  let { error: useErr } = await supabase.from('invite_codes').update({ used_by: userData.user.id }).eq('id', invite.id)
  if (useErr) ({ error: useErr } = await supabase.from('invite_codes').update({ used_by: userData.user.id }).eq('id', invite.id))
  if (useErr) {
    // код не удалось пометить — откатываем регистрацию, иначе через 10 минут код снова стал бы свободным
    console.error('[register] invite', useErr.message)
    await supabase.auth.admin.deleteUser(userData.user.id).catch(() => {})
    await supabase.from('invite_codes').update({ used_at: null }).eq('id', invite.id)
    return fail(t('regapi.create_or_exists'), 503)
  }

  return NextResponse.json({ success: true })
}
