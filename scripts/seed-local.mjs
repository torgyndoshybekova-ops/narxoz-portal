// Наполнение ЛОКАЛЬНОЙ базы Supabase демо-данными (запуск только против локального адреса).
// Запуск: node --env-file=.env.lan scripts/seed-local.mjs
// Повторный запуск безопасен: существующие записи пропускаются.
import { createClient } from '@supabase/supabase-js'

// скрипт работает с базой напрямую (127.0.0.1:54321): адрес из .env.lan может быть https://narxoz.local:8443
// через Caddy, который запущен только вместе с lan-secure.sh, — тогда был бы «fetch failed»
const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const url = process.env.SEED_URL || (envUrl && !envUrl.includes('supabase.co') ? 'http://127.0.0.1:54321' : envUrl)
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
  { email: 'canteen@demo.kz', name: 'Столовая колледжа', role: 'canteen' },
  { email: 'smm@demo.kz', name: 'SMM колледжа', role: 'smm' },
  { email: 'nurse@demo.kz', name: 'Медсестра колледжа', role: 'nurse' },
  { email: 'psychologist@demo.kz', name: 'Педагог-психолог', role: 'psychologist' },
  { email: 'social@demo.kz', name: 'Социальный педагог', role: 'social_ped' },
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
// student1 — староста группы A-1: может вызвать медсестру
await sb.from('profiles').update({ is_group_monitor: true }).eq('id', students[0].id)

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
// ВСК: СРС, СРОС (в командах) и контрольные для группы A-1; одна курсовая
{
  const now = new Date()
  const m = now.getMonth() + 1
  const year = m >= 9 ? now.getFullYear() : now.getFullYear() - 1
  const sem = m >= 9 ? 1 : 2
  const d = (mo, day) => `${sem === 1 ? year : year + 1}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const [m1, m2] = sem === 1 ? [10, 12] : [3, 5]
  const a1 = students.filter((st) => st.group === 'A-1')
  for (const as of assigns.filter((x) => x.group === 'A-1').slice(0, 2)) {
    const { data: ex } = await sb.from('assessments').select('id').eq('subject_id', as.subject).eq('group_id', groupId['A-1']).eq('academic_year', year).eq('semester', sem).limit(1)
    if (ex?.length) continue
    const WORKS = [
      { vsk: 1, kind: 'srs', title: 'Реферат по теме раздела', due_date: d(m1, 5) },
      { vsk: 1, kind: 'sros', title: 'Мини-проект в командах', due_date: d(m1, 15), team_work: true },
      { vsk: 1, kind: 'vsk', title: 'Рубежная контрольная №1', due_date: d(m1, 28) },
      { vsk: 2, kind: 'srs', title: 'Задачи для самостоятельного решения', due_date: d(m2, 10) },
      { vsk: 2, kind: 'sros', title: 'Защита группового проекта', due_date: d(m2, 18), team_work: true },
    ]
    const { data: rows, error } = await sb.from('assessments').insert(WORKS.map((w) => ({ team_work: false, ...w, subject_id: as.subject, group_id: groupId['A-1'], teacher_id: as.teacher, academic_year: year, semester: sem })))
      .select('id, vsk, kind, team_work')
    if (error) die('assessments', error)
    const sc = []
    for (const w of rows.filter((r) => r.vsk === 1)) {
      a1.forEach((st, i) => sc.push({ assessment_id: w.id, student_id: st.id, value: 55 + ((i * 17 + w.kind.length * 11) % 45), team: w.team_work ? (i % 2) + 1 : null }))
    }
    if (sc.length) { const r = await sb.from('assessment_scores').insert(sc); if (r.error) die('assessment_scores', r.error) }
  }
  const st = a1[0]
  const as = assigns.find((x) => x.group === 'A-1')
  const { data: exW } = await sb.from('course_works').select('id').eq('student_id', st.id).limit(1)
  if (st && as && !exW?.length) {
    const { data: w, error } = await sb.from('course_works').insert({ student_id: st.id, subject_id: as.subject, supervisor_id: as.teacher, academic_year: year, semester: sem, title: 'Разработка системы учёта студентов колледжа' }).select('id').single()
    if (error) die('course_works', error)
    await sb.from('course_works').update({ status: 'approved', supervisor_note: 'Добавьте в литературу 2–3 источника за последние 5 лет.' }).eq('id', w.id)
    const { data: stg } = await sb.from('course_work_stages').select('id').eq('work_id', w.id).order('sort').limit(1)
    if (stg?.length) await sb.from('course_work_stages').update({ done: true }).eq('id', stg[0].id)
  }
}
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

// 7. воспитательная работа: мероприятия с баллами и отметками, план кураторских часов, отчёт, карточка
const { data: educator } = await sb.from('profiles').select('id').eq('email', 'educator@demo.kz').single()
const DAY = 86400000
const EVENTS = [
  { title: 'Посвящение в студенты', emoji: '🎉', daysAgo: 20, points: 5, share: 0.9, kind: 'culture' },
  { title: 'Субботник во дворе колледжа', emoji: '🌳', daysAgo: 12, points: 3, share: 0.5, kind: 'volunteer' },
  { title: 'Турнир по волейболу', emoji: '🏐', daysAgo: 5, points: 4, share: 0.35, kind: 'sport' },
]
for (const [ei, e] of EVENTS.entries()) {
  const starts = new Date(Date.now() - e.daysAgo * DAY)
  let { data: ev } = await sb.from('events').select('id').eq('title', e.title).maybeSingle()
  if (!ev) {
    const ins = await sb.from('events').insert({
      title: e.title, emoji: e.emoji, points: e.points, kind: e.kind, created_by: educator.id, location: 'Narxoz College',
      starts_at: starts.toISOString(), created_at: new Date(starts.getTime() - 7 * DAY).toISOString(),
    }).select('id').single()
    if (ins.error) die('events', ins.error)
    ev = ins.data
  } else {
    await sb.from('events').update({ kind: e.kind }).eq('id', ev.id) // старые демо-мероприятия получают тип
  }
  // детерминированно: часть студентов отмечается, группа A-1 самая активная
  const rows = students
    .filter((st, i) => ((i * 7 + ei * 3) % 10) / 10 < e.share + (st.group === 'A-1' ? 0.25 : 0))
    .map((st) => ({ event_id: ev.id, user_id: st.id, method: 'manual', marked_by: educator.id }))
  if (rows.length) {
    const { error } = await sb.from('event_checkins').upsert(rows, { onConflict: 'event_id,user_id', ignoreDuplicates: true })
    if (error) die('event_checkins', error)
  }
}
// предстоящее мероприятие с лимитом мест и идеи студентов (вкладки «Идеи» и «Рейтинг»)
{
  const title = 'Кино-вечер на английском'
  const { data: exF } = await sb.from('events').select('id').eq('title', title).maybeSingle()
  if (!exF) {
    const { error } = await sb.from('events').insert({ title, emoji: '🎬', kind: 'cinema', capacity: 30, points: 2, created_by: educator.id, location: 'Актовый зал',
      description: 'Смотрим фильм с английскими субтитрами, потом обсуждаем.', starts_at: new Date(Date.now() + 3 * DAY).toISOString() })
    if (error) die('events (кино)', error)
  }
  const IDEAS = [
    { title: 'Турнир по шахматам между группами', kind: 'sport', description: 'По 3 игрока от группы, финал в актовом зале', status: 'approved', reply: 'Проведём в декабре!' },
    { title: 'Вечер настольных игр', kind: 'culture', description: null, status: 'new', reply: null },
    { title: 'Субботник в парке у колледжа', kind: 'volunteer', description: 'Уберём территорию и посадим деревья', status: 'new', reply: null },
  ]
  for (const [i, idea] of IDEAS.entries()) {
    const author = students[i % students.length]
    const { data: exI } = await sb.from('event_ideas').select('id').eq('title', idea.title).maybeSingle()
    if (exI) continue
    const { data: row, error } = await sb.from('event_ideas').insert({ ...idea, author_id: author.id }).select('id').single()
    if (error) die('event_ideas', error)
    const voters = students.filter((_, j) => (j + i) % (i + 2) === 0).slice(0, 8 - i * 2)
    if (voters.length) await sb.from('event_idea_votes').insert(voters.map((v) => ({ idea_id: row.id, user_id: v.id })))
  }
}
const TOPICS = [
  { title: 'Адаптация первокурсников', daysAgo: 25 },
  { title: 'Профилактика правонарушений', daysAgo: 10 },
  { title: 'Кибербезопасность и личные данные', daysAgo: 3 },
  { title: 'Здоровый образ жизни', daysAgo: -7 },
]
const topicId = {}
for (const t of TOPICS) {
  const { data: ex } = await sb.from('curator_topics').select('id').eq('title', t.title).maybeSingle()
  if (ex) { topicId[t.title] = ex.id; continue }
  const planned = new Date(Date.now() - t.daysAgo * DAY).toISOString().slice(0, 10)
  const { data, error } = await sb.from('curator_topics').insert({ title: t.title, planned_on: planned, created_by: educator.id }).select('id').single()
  if (error) die('curator_topics', error)
  topicId[t.title] = data.id
}
// A-1 провела две темы, A-2 — одну, B-1 отстаёт
const HELD = [['A-1', 0, 'Обсудили расписание, правила колледжа, кружки.'], ['A-1', 1, 'Пригласили инспектора, разобрали ситуации.'], ['A-2', 0, 'Знакомство группы, выбрали старосту.']]
for (const [g, ti, report] of HELD) {
  const t = TOPICS[ti]
  const { error } = await sb.from('curator_hours').upsert({
    topic_id: topicId[t.title], group_id: groupId[g], curator_id: teacherIds[GROUPS.indexOf(g)],
    held_on: new Date(Date.now() - (t.daysAgo - 1) * DAY).toISOString().slice(0, 10), title: t.title, attended: 3, report,
  }, { onConflict: 'topic_id,group_id', ignoreDuplicates: true })
  if (error && !/duplicate|ON CONFLICT/.test(error.message)) die('curator_hours', error)
}
const caseStudent = students.find((st) => st.group === 'B-1')
const { data: exCase } = await sb.from('support_cases').select('id').eq('student_id', caseStudent.id).maybeSingle()
if (!exCase) {
  const { data: c, error } = await sb.from('support_cases').insert({ student_id: caseStudent.id, opened_by: educator.id, reason: 'Пропуски по понедельникам, два несданных ДЗ.' }).select('id').single()
  if (error) die('support_cases', error)
  await sb.from('support_actions').insert([
    { case_id: c.id, kind: 'talk', note: 'Беседа: подрабатывает по выходным, не высыпается. Договорились о плане сдачи ДЗ.', author_id: educator.id, action_date: new Date(Date.now() - 4 * DAY).toISOString().slice(0, 10) },
    { case_id: c.id, kind: 'parents', note: 'Звонок маме: в курсе, обещала проследить за режимом.', author_id: educator.id, action_date: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10) },
  ])
}
await sb.from('notifications').update({ is_read: true }).eq('is_read', false)

// 9. Остальные разделы — чтобы на показе ни одна страница не была пустой.
//    Каждый блок добавляется один раз: при повторном запуске пропускается.
async function once(table, check, rows, label) {
  const { count } = await check(sb.from(table).select('id', { count: 'exact', head: true }))
  if (count) return
  const { error } = await sb.from(table).insert(rows)
  if (error) die(label || table, error)
}
const byEmail = async (email) => (await sb.from('profile_private').select('id').eq('email', email).maybeSingle()).data?.id
const nurseId = await byEmail('nurse@demo.kz')
const socialId = await byEmail('social@demo.kz')
const smmId = await byEmail('smm@demo.kz')
const adminDemoId = await byEmail('admin@demo.kz')
const iso = (ms) => new Date(ms).toISOString()

// домашние задания: прошедшие (сданы/оценены/просрочены) и будущие
const HW = ['Конспект параграфа и 5 вопросов', 'Практическая работа №3', 'Решить задачи 1–10', 'Подготовить доклад на 5 минут', 'Тест по пройденной теме']
const hwIds = []
for (const [i, a] of assigns.entries()) {
  if (i % 2) continue // по одному-два задания на группу и предмет — не перегружаем
  const due = Date.now() + ((i % 3) - 1) * 3 * DAY + 10 * 3600000 // −3 дня, сегодня, +3 дня
  const title = HW[i % HW.length]
  const { data: ex } = await sb.from('homework').select('id').eq('teacher_id', a.teacher).eq('subject_id', a.subject).eq('group_id', groupId[a.group]).eq('title', title).maybeSingle()
  if (ex) { hwIds.push({ id: ex.id, a, due }); continue }
  const { data, error } = await sb.from('homework').insert({
    teacher_id: a.teacher, subject_id: a.subject, group_id: groupId[a.group], title,
    description: 'Сдать в портале: текстом или файлом. Вопросы — в личные сообщения преподавателю.', due_at: iso(due),
  }).select('id').single()
  if (error) die('homework', error)
  hwIds.push({ id: data.id, a, due })
}
for (const h of hwIds.filter((x) => x.due < Date.now())) {
  for (const [k, s] of students.filter((x) => x.group === h.a.group).entries()) {
    if (k === 3) continue // один студент не сдал — для «долгов»
    const graded = k % 2 === 0
    await sb.from('homework_submissions').upsert({
      homework_id: h.id, student_id: s.id, answer_text: 'Готово, ответы во вложении.', status: graded ? 'graded' : 'submitted',
      grade: graded ? 70 + ((hash(s.id + h.id) % 30)) : null, feedback: graded ? 'Хорошая работа, обратите внимание на оформление.' : null,
      submitted_at: iso(h.due - DAY), graded_at: graded ? iso(h.due + 3600000) : null,
    }, { onConflict: 'homework_id,student_id', ignoreDuplicates: true })
  }
}

// похвалы от кураторов
const KINDS = ['great_week', 'excellent_work', 'keep_it_up', 'visible_progress', 'team_player', 'perfect_focus']
await once('praises', (q) => q, students.filter((_, i) => i % 2 === 0).map((s, i) => ({
  student_id: s.id, sender_id: teacherIds[GROUPS.indexOf(s.group)], kind: KINDS[i % KINDS.length],
  comment: ['Отлично выступил(а) на паре!', 'Помог(ла) одногруппникам с заданием', 'Заметный рост за месяц', null][i % 4],
  created_at: iso(Date.now() - (i + 1) * DAY),
})), 'praises')

// итоговые за 1 семестр (текущий учебный год)
const yearNow = (() => { const d = new Date(); return d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1 })()
{
  const { count } = await sb.from('final_grades').select('id', { count: 'exact', head: true }).eq('academic_year', yearNow)
  if (!count) {
    const rows = []
    for (const a of assigns) for (const s of students.filter((x) => x.group === a.group)) {
      rows.push({ student_id: s.id, subject_id: a.subject, group_id: groupId[a.group], teacher_id: a.teacher, academic_year: yearNow, period_type: 'semester', period_number: 1, value: 60 + (hash(s.id + a.subject) % 40) })
    }
    const { error } = await sb.from('final_grades').insert(rows)
    if (error) die('final_grades', error)
  }
}

// столовая: меню
await once('canteen_items', (q) => q, [
  { name: 'Капучино', category: 'coffee', price: 700, portion: '300 мл', emoji: '☕', status: 'in_stock', on_menu: true, popular: true, sort: 1 },
  { name: 'Американо', category: 'coffee', price: 550, portion: '300 мл', emoji: '☕', status: 'in_stock', on_menu: true, sort: 2 },
  { name: 'Самса с говядиной', category: 'bakery', price: 350, emoji: '🥟', status: 'low', on_menu: true, popular: true, sort: 3 },
  { name: 'Плов', category: 'hot', price: 1200, portion: '300 г', emoji: '🍛', status: 'in_stock', on_menu: true, popular: true, sort: 4 },
  { name: 'Борщ', category: 'soup', price: 800, portion: '250 мл', emoji: '🍲', status: 'in_stock', on_menu: true, sort: 5 },
  { name: 'Салат «Цезарь»', category: 'salad', price: 900, emoji: '🥗', status: 'in_stock', on_menu: true, sort: 6 },
  { name: 'Чизкейк', category: 'dessert', price: 650, emoji: '🍰', status: 'out', on_menu: true, sort: 7 },
  { name: 'Морс', category: 'drinks', price: 300, portion: '0,3 л', emoji: '🧃', status: 'in_stock', on_menu: true, sort: 8 },
], 'canteen_items')

// библиотека: фонд
await once('books', (q) => q, [
  { title: 'Мастер и Маргарита', author: 'М. Булгаков', category: 'fiction', total_copies: 4 },
  { title: 'Абай жолы', author: 'М. Әуезов', category: 'fiction', total_copies: 3 },
  { title: 'Алгебра и начала анализа, 10 класс', author: 'А. Абылкасымова', category: 'textbook', total_copies: 10 },
  { title: 'Базы данных: учебное пособие', author: 'В. Голицына', category: 'academic', total_copies: 5 },
  { title: 'Изучаем Python', author: 'М. Лутц', category: 'academic', total_copies: 2 },
  { title: 'English Grammar in Use', author: 'R. Murphy', category: 'textbook', total_copies: 6 },
], 'books')

// чат группы A-1 и личная переписка куратора с родителем
{
  const name = 'A-1 · общий чат'
  let { data: ch } = await sb.from('channels').select('id').eq('name', name).maybeSingle()
  if (!ch) {
    const ins = await sb.from('channels').insert({ name, type: 'custom', group_id: groupId['A-1'], created_by: teacherIds[0], description: 'Объявления и вопросы группы' }).select('id').single()
    if (ins.error) die('channels', ins.error)
    ch = ins.data
    const members = [teacherIds[0], ...students.filter((s) => s.group === 'A-1').map((s) => s.id)]
    await sb.from('channel_members').insert(members.map((user_id) => ({ channel_id: ch.id, user_id })))
    const a1 = students.filter((s) => s.group === 'A-1')
    const msgs = [
      [teacherIds[0], 'Доброе утро! Завтра пара по информатике в 205 кабинете.'],
      [a1[1].id, 'Спасибо! А ноутбуки брать?'],
      [teacherIds[0], 'Да, у кого есть. Остальным выдадим в кабинете.'],
      [a1[0].id, 'Принято 👍 Напомню всем перед парой.'],
    ]
    for (const [i, [sender_id, content]] of msgs.entries()) {
      await sb.from('messages').insert({ channel_id: ch.id, sender_id, content, created_at: iso(Date.now() - (msgs.length - i) * 600000) })
    }
  }
  const parentId = await byEmail('parent@demo.kz')
  const { count } = await sb.from('direct_messages').select('id', { count: 'exact', head: true }).eq('sender_id', parentId)
  if (!count && parentId) {
    await sb.from('direct_messages').insert([
      { sender_id: parentId, recipient_id: teacherIds[0], content: 'Здравствуйте! Как Аружан справляется с математикой?', created_at: iso(Date.now() - 2 * 3600000), read_at: iso(Date.now() - 3500000), delivered_at: iso(Date.now() - 3600000) },
      { sender_id: teacherIds[0], recipient_id: parentId, content: 'Здравствуйте! Хорошо, на прошлой неделе получила 92 за контрольную. Есть одна несданная работа — напомните, пожалуйста 🙂', created_at: iso(Date.now() - 3000000) },
    ])
  }
}

// анонс SMM (опубликован)
if (smmId) {
  await once('announcements', (q) => q, [{
    author_id: smmId, title: 'День открытых дверей в субботу', emoji: '🎓', audience: 'all', status: 'published',
    body: 'Ждём абитуриентов и родителей в 11:00 в актовом зале: экскурсия по колледжу, мастер-классы и ответы на вопросы.',
    reviewed_by: smmId, reviewed_at: iso(Date.now() - DAY), published_at: iso(Date.now() - DAY),
  }], 'announcements')
}

// медпункт: закрытый вызов вчера (для истории и сводки), соцпедагог: льготная категория и помощь
if (nurseId) {
  await once('help_calls', (q) => q, [{
    created_by: teacherIds[1], room: '205', kind: 'pain', note: 'Студентке плохо, кружится голова', status: 'closed',
    accepted_by: nurseId, created_at: iso(Date.now() - DAY - 3600000), accepted_at: iso(Date.now() - DAY - 3540000),
    arrived_at: iso(Date.now() - DAY - 3300000), closed_at: iso(Date.now() - DAY - 2400000), outcome: 'Измерила давление, дала воды, через 15 минут вернулась на пару',
  }], 'help_calls')
}
if (socialId) {
  await once('social_benefits', (q) => q, [
    { student_id: students[5].id, category: 'large_family', doc_until: new Date(Date.now() + 200 * DAY).toISOString().slice(0, 10), created_by: socialId },
    { student_id: students[9].id, category: 'low_income', doc_until: new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10), note: 'Нужно обновить справку', created_by: socialId },
  ], 'social_benefits')
  await once('social_support', (q) => q, [{ student_id: students[5].id, kind: 'meals', note: 'Бесплатное питание на семестр', created_by: socialId }], 'social_support')
}
void adminDemoId

console.log(`Готово. Студентов: ${students.length}, оценок: ${grd.length}, отметок посещаемости: ${att.length}.`)
console.log(`Входы (пароль у всех ${PASSWORD}): admin@demo.kz, director@demo.kz, deputy@demo.kz, educator@demo.kz, registrar@demo.kz, canteen@demo.kz, smm@demo.kz, nurse@demo.kz, psychologist@demo.kz, social@demo.kz, teacher1@demo.kz, student1@demo.kz, parent@demo.kz, guard@demo.kz, library@demo.kz`)
console.log('Коды приглашения: DEMO-STUDENT-A1, DEMO-TEACHER')
