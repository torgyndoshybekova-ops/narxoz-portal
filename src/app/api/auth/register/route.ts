import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(request: Request) {
  const { email, password, fullName, inviteCode } = await request.json()

  if (!email || !password || !fullName || !inviteCode) {
    return NextResponse.json({ error: 'Заполните все поля' }, { status: 400 })
  }

  const supabase = createAdminClient()

  // 1. Проверяем код приглашения
  const { data: invite, error: inviteError } = await supabase
    .from('invite_codes')
    .select('*')
    .eq('code', inviteCode)
    .is('used_by', null)
    .maybeSingle()

  if (inviteError || !invite) {
    return NextResponse.json({ error: 'Код приглашения недействителен или уже использован' }, { status: 400 })
  }

  if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
    return NextResponse.json({ error: 'Срок действия кода истёк' }, { status: 400 })
  }

  // 2. Создаём пользователя с ролью, группой и (для родителя) ссылкой на ребёнка ИЗ КОДА
  const { data: userData, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role: invite.role,
      group_id: invite.group_id,
      child_id: invite.student_id,
    },
  })

  if (createError || !userData.user) {
    return NextResponse.json(
      { error: createError?.message || 'Не удалось создать пользователя' },
      { status: 400 }
    )
  }

  // 3. Помечаем код использованным
  await supabase
    .from('invite_codes')
    .update({ used_by: userData.user.id, used_at: new Date().toISOString() })
    .eq('id', invite.id)

  return NextResponse.json({ success: true })
}
