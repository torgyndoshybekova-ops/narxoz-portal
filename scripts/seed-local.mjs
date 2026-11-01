// Наполнение ЛОКАЛЬНОЙ базы Supabase демо-данными (запуск только против локального адреса).
// Запуск: node --env-file=.env.lan scripts/seed-local.mjs
// Повторный запуск безопасен: существующие записи пропускаются.
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Нет NEXT_PUBLIC_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY (файл .env.lan)')
  process.exit(1)
}
if (url.includes('supabase.co')) {
  console.error('Отказ: это облачный адрес. Скрипт только для локальной базы.')
  process.exit(1)
}

const sb = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
const PASSWORD = 'Demo12345'

const GROUPS = ['A-1', 'A-2', 'B-1']
const SUBJECTS = ['Математика', 'Информатика', 'Базы данных', 'Веб-программирование', 'Английский язык', 'Физкультура']
const TEACHERS = [
  { email: 'teacher1@demo.kz', name: 'Сауле Нурпеисова' },
  { email: 'teacher2@demo.kz', name: 'Ержан Мусин' },
  { email: 'teacher3@demo.kz', name: 'Динара Касымова' },
]
const STUDENTS = {
  'A-1': ['Аружан Серікова', 'Диас Қалиев', 'Мадина Тәжібаева', 'Тимур Ахметов'],
  'A-2': ['Нұрбек Әбенов', 'Айгерім Мұратова', 'Ерлан Оспанов', 'Дана Ермекова'],
  'B-1': ['Жансая Бекова', 'Әлихан Нұрғалиев', 'Камила Дәулетова', 'Руслан Сапаров'],
}
const OTHERS = [
  { email: 'admin@demo.kz', name: 'Администратор Портала', role: 'admin' },
  { email: 'guard@demo.kz', name: 'Берик Жумабаев', role: 'guard' },
  { email: 'library@demo.kz', name: 'Гульнара Ибраева', role: 'library' },
  { email: 'director@demo.kz', name: 'Директор Колледжа', role: 'director' },
  { email: 'deputy@demo.kz', name: 'Заместитель по учебной работе', role: 'deputy' },
  { email: 'educator@demo.kz', name: 'Заместитель по воспитательной работе', role: 'educator' },
  { email: 'registrar@demo.kz', name: 'Регистратор', role: 'registrar' },
]
const ROOMS = ['101', '102', '205', '210', '305', 'Спортзал']
const BELLS = [['08:00', '08:45'], ['08:50', '09:35'], ['09:40', '10:25'], ['11:20', '12:05'], ['12:10', '12:55']]

function die(where, error) {
  console.error(`Ошибка (${where}):`, error.message)
  process.exit(1)
}
function hash(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}
async function ensureUser(email, name, meta) {
  const { data: existing } = await sb.from('profile_private').select('id').eq('email', email).maybeSingle()
  if (existing) return existing.id
  const { data, error } = await sb.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name, ...meta }, app_metadata: meta,
  })
  if (error) die('создание ' + email, error)
  return data.user.id
}
async function ensureByName(table, name, extra = {}) {
  const { data: ex } = await sb.from(table).select('id').eq('name', name).maybeSingle()
  if (ex) return ex.id
  const { data, error } = await sb.from(table).insert({ name, ...extra }).select('id').single()
  if (error) die(table + ' ' + name, error)
  return data.id
}

// 1. группы и предметы
const groupId = {}
for (const g of GROUPS) groupId[g] = await ensureByName('groups', g)
const subjectId = {}
for (const s of SUBJECTS) subjectId[s] = await ensureByName('subjects', s)

// 2. пользователи
const teacherIds = []
for (const t of TEACHERS) teacherIds.push(await ensureUser(t.email, t.name, { role: 'teacher' }))
for (const o of OTHERS) await ensureUser(o.email, o.name, { role: o.role })

const students = []
let n = 0
for (const g of GROUPS) {
  for (const name of STUDENTS[g]) {
    n++
    const id = await ensureUser(`student${n}@demo.kz`, name, { role: 'student', group_id: groupId[g] })
    students.push({ id, group: g, name })
  }
}
await ensureUser('parent@demo.kz', 'Асель Серікова (родитель)', { role: 'parent', child_id: students[0].id })

// классный руководитель
for (let i = 0; i < GROUPS.length; i++) {
  await sb.from('groups').update({ homeroom_teacher_id: teacherIds[i] }).eq('id', groupId[GROUPS[i]])
}

// 3. назначения и расписание
const assigns = []
for (let gi = 0; gi < GROUPS.length; gi++) {
  for (let si = 0; si < 5; si++) {
    const subject = SUBJECTS[(gi + si) % SUBJECTS.length]
    const teacher = teacherIds[(gi + si) % teacherIds.length]
    const g = GROUPS[gi]
    let { data: ts } = await sb.from('teacher_subjects').select('id')
      .eq('teacher_id', teacher).eq('subject_id', subjectId[subject]).eq('group_id', groupId[g]).maybeSingle()
    if (!ts) {
      const ins = await sb.from('teacher_subjects')
        .insert({ teacher_id: teacher, subject_id: subjectId[subject], group_id: groupId[g] }).select('id').single()
      if (ins.error) die('teacher_subjects', ins.error)
      ts = ins.data
      const day = si + 1
      const bell = BELLS[(gi + si) % BELLS.length]
      const les = await sb.from('lessons').insert({
        teacher_subject_id: ts.id, day_of_week: day, start_time: bell[0], end_time: bell[1], room: ROOMS[(gi + si) % ROOMS.length],
      })
      if (les.error) die('lessons', les.error)
    }
    assigns.push({ id: ts.id, teacher, subject: subjectId[subject], group: g })
  }
}

// 4. оценки и посещаемость за последние 3 недели (только будни)
const days = []
for (let d = 21; d >= 1; d--) {
  const dt = new Date(Date.now() - d * 86400000)
  if (dt.getUTCDay() % 6 !== 0) days.push(dt.toISOString().slice(0, 10))
}
const att = []
const grd = []
for (const a of assigns) {
  for (const s of students.filter((x) => x.group === a.group)) {
    for (const day of days) {
      const h = hash(`${s.id}${a.id}${day}`)
      if (hash(`${a.id}${day}`) % 2 === 0) {
        const r = h % 100
        att.push({
          student_id: s.id, subject_id: a.subject, group_id: groupId[a.group], teacher_id: a.teacher, lesson_date: day,
          status: r < 85 ? 'present' : r < 92 ? 'late' : r < 97 ? 'absent' : 'excused',
        })
      }
      if (hash(`d${s.id}${a.id}${day}`) % 3 === 0) {
        grd.push({
          student_id: s.id, subject_id: a.subject, teacher_id: a.teacher, group_id: groupId[a.group],
          value: 50 + (hash(`g${s.id}${a.id}${day}`) % 49), lesson_date: day,
        })
      }
    }
  }
}
for (let i = 0; i < att.length; i += 200) {
  const { error } = await sb.from('attendance').upsert(att.slice(i, i + 200), { onConflict: 'student_id,subject_id,group_id,lesson_date', ignoreDuplicates: true })
  if (error) die('attendance', error)
}
for (let i = 0; i < grd.length; i += 200) {
  const { error } = await sb.from('grades').upsert(grd.slice(i, i + 200), { onConflict: 'student_id,subject_id,group_id,lesson_date', ignoreDuplicates: true })
  if (error) die('grades', error)
}

// 5. автоуведомления от триггеров помечаем прочитанными, чтобы колокольчик не был забит
await sb.from('notifications').update({ is_read: true }).eq('is_read', false)

// 6. коды приглашения для демонстрации регистрации
const { data: admin } = await sb.from('profiles').select('id').eq('email', 'admin@demo.kz').single()
const codes = [
  { code: 'DEMO-STUDENT-A1', role: 'student', group_id: groupId['A-1'] },
  { code: 'DEMO-TEACHER', role: 'teacher', group_id: null },
]
for (const c of codes) {
  const { data: ex } = await sb.from('invite_codes').select('id').eq('code', c.code).maybeSingle()
  if (!ex) {
    const { error } = await sb.from('invite_codes').insert({ ...c, created_by: admin.id, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() })
    if (error) die('invite_codes', error)
  }
}

console.log(`Готово. Студентов: ${students.length}, оценок: ${grd.length}, отметок посещаемости: ${att.length}.`)
console.log(`Входы (пароль у всех ${PASSWORD}): admin@demo.kz, director@demo.kz, deputy@demo.kz, educator@demo.kz, registrar@demo.kz, teacher1@demo.kz, student1@demo.kz, parent@demo.kz, guard@demo.kz, library@demo.kz`)
console.log('Коды приглашения: DEMO-STUDENT-A1, DEMO-TEACHER')
