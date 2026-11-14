import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Нет NEXT_PUBLIC_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY (запускайте с --env-file=.env.local)')
  process.exit(1)
}

// демо-аккаунты с известным паролем — только в локальной базе, никогда в облаке
if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(url)) {
  console.error('Отказ: скрипт создаёт демо-аккаунты с известным паролем и работает только с локальной базой (127.0.0.1 / localhost).')
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

const PASSWORD = 'Demo12345'
const STUDENTS = [
  { group: 'A-1', email: 'aruzhan.s@demo.kz', name: 'Аружан Серікова' },
  { group: 'A-1', email: 'dias.k@demo.kz', name: 'Диас Қалиев' },
  { group: 'A-1', email: 'madina.t@demo.kz', name: 'Мадина Тәжібаева' },
  { group: 'A-2', email: 'nurbek.a@demo.kz', name: 'Нұрбек Әбенов' },
  { group: 'A-2', email: 'aigerim.m@demo.kz', name: 'Айгерім Мұратова' },
  { group: 'A-2', email: 'yerlan.o@demo.kz', name: 'Ерлан Оспанов' },
  { group: 'B-1', email: 'zhansaya.b@demo.kz', name: 'Жансая Бекова' },
  { group: 'B-1', email: 'alikhan.n@demo.kz', name: 'Әлихан Нұрғалиев' },
  { group: 'B-1', email: 'kamila.d@demo.kz', name: 'Камила Дәулетова' },
]

const { data: groups, error: gErr } = await supabase.from('groups').select('id, name')
if (gErr) { console.error('groups:', gErr.message); process.exit(1) }
const groupId = Object.fromEntries(groups.map((g) => [g.name, g.id]))

let created = 0, skipped = 0
for (const s of STUDENTS) {
  const gid = groupId[s.group]
  if (!gid) { console.log(`Группа ${s.group} не найдена, пропуск ${s.email}`); skipped++; continue }
  const { error } = await supabase.auth.admin.createUser({
    email: s.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: s.name },
    app_metadata: { role: 'student', group_id: gid },
  })
  if (error) { console.log(`Пропуск ${s.email}: ${error.message}`); skipped++ }
  else { console.log(`Создан ${s.email} → ${s.group}`); created++ }
}
console.log(`Готово: создано ${created}, пропущено ${skipped}. Пароль: ${PASSWORD}`)
