// Наполнение ЛОКАЛЬНОЙ базы Supabase правдоподобными демо-данными (запуск только против локального адреса).
// Запуск (лучше на чистой базе):
//   supabase db reset && node --env-file=.env.lan scripts/seed-local.mjs
// Повторный запуск безопасен: существующие записи пропускаются.
// Все люди вымышленные: имена собираются из списков повторяемым «случайным» образом.
import { createClient } from '@supabase/supabase-js'
import { deflateSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// скрипт работает с базой напрямую (127.0.0.1:54321): адрес из .env.lan может быть https://narxoz.local:4443/sb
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
const SEED_START = new Date(Date.now() - 5000).toISOString()
const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString()
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)))
const log = (s) => console.log('· ' + s)

const GROUPS = ['A-1', 'A-2', 'B-1', 'B-2']
const GROUP_SIZE = 18
// названия — как в колледже: БК-121 = специальность, 1-я цифра — курс, дальше номер группы.
// Ключи A-1… остались внутри скрипта, чтобы не переписывать всё; в базе и на экране — названия ниже.
// 4-й курс назван ПО-411 (а не ПО-421), чтобы «Перевести группы на следующий курс» не упёрлось в занятое имя ПО-421.
const GROUP_NAME = { 'A-1': 'БК-121', 'A-2': 'БК-221', 'B-1': 'ПО-321', 'B-2': 'ПО-411' }
const GROUP_COURSE = { 'A-1': 1, 'A-2': 2, 'B-1': 3, 'B-2': 4 }
// у каждого преподавателя свой предмет и свой кабинет; perWeek — пар в неделю у каждой группы (итого 15 = 5 дней × 3 пары)
const TEACHERS = [
  { email: 'teacher1@demo.kz', name: 'Сауле Нурпеисова', subject: 'Математика', room: '101', perWeek: 2 },
  { email: 'teacher2@demo.kz', name: 'Ержан Мусин', subject: 'Информатика', room: '205', perWeek: 2 },
  { email: 'teacher3@demo.kz', name: 'Динара Касымова', subject: 'Базы данных', room: '210', perWeek: 2 },
  { email: 'teacher4@demo.kz', name: 'Арман Жакупов', subject: 'Веб-программирование', room: '211', perWeek: 2 },
  { email: 'teacher5@demo.kz', name: 'Елена Ковалёва', subject: 'Английский язык', room: '305', perWeek: 2 },
  { email: 'teacher6@demo.kz', name: 'Бауыржан Сейткали', subject: 'Физкультура', room: 'Спортзал', perWeek: 1 },
  { email: 'teacher7@demo.kz', name: 'Гульмира Абдрахманова', subject: 'Казахский язык', room: '302', perWeek: 2 },
  { email: 'teacher8@demo.kz', name: 'Олжас Тулегенов', subject: 'История Казахстана', room: '303', perWeek: 2 },
]
const SUBJECTS = TEACHERS.map((t) => t.subject)
// звонки — те же, что в src/lib/bells.ts (уроки по 45 минут, обед 10:30–11:15).
// Предмет в слоте идёт «парой»: два урока подряд — 1–2, 3–4 (через обед), 5–6
const BELLS = [['08:00', '08:45'], ['08:50', '09:35'], ['09:40', '10:25'], ['11:20', '12:05'], ['12:10', '12:55'], ['13:00', '13:45']]
const PAIRS = [[BELLS[0], BELLS[1]], [BELLS[2], BELLS[3]], [BELLS[4], BELLS[5]]]
// первые студенты групп — прежние демо-аккаунты student1…student12 (их почты не меняются)
const STUDENTS = {
  'A-1': ['Аружан Серікова', 'Диас Қалиев', 'Мадина Тәжібаева', 'Тимур Ахметов'],
  'A-2': ['Нұрбек Әбенов', 'Айгерім Мұратова', 'Ерлан Оспанов', 'Дана Ермекова'],
  'B-1': ['Жансая Бекова', 'Әлихан Нұрғалиев', 'Камила Дәулетова', 'Руслан Сапаров'],
  'B-2': [],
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
  { email: 'tech@demo.kz', name: 'Нурлан Ахметов (IT)', role: 'tech' },
  { email: 'janitor@demo.kz', name: 'Гульсара Ибрагимова (уборка)', role: 'janitor' },
]

// словари для вымышленных имён
const M_FIRST = ['Алихан', 'Нурсултан', 'Данияр', 'Ерасыл', 'Арсен', 'Темирлан', 'Санжар', 'Бекзат', 'Адиль', 'Максим', 'Артём', 'Дмитрий', 'Айбек', 'Ислам', 'Мирас', 'Асхат', 'Жандос', 'Рамазан', 'Кирилл', 'Ансар']
const F_FIRST = ['Айым', 'Дильназ', 'Аяулым', 'Томирис', 'Асель', 'Жанель', 'Сабина', 'Алина', 'Мадина', 'Арина', 'Камила', 'Аида', 'Інжу', 'Балнур', 'Софья', 'Анель', 'Диана', 'Назерке', 'Ақбота', 'Виктория']
const SURNAMES = [
  ['Жумабаев', 'Жумабаева'], ['Сейтжанов', 'Сейтжанова'], ['Касымов', 'Касымова'], ['Нурланов', 'Нурланова'],
  ['Абдуллаев', 'Абдуллаева'], ['Тлеубаев', 'Тлеубаева'], ['Иванов', 'Иванова'], ['Ким', 'Ким'], ['Смагулов', 'Смагулова'],
  ['Байжанов', 'Байжанова'], ['Омаров', 'Омарова'], ['Кузнецов', 'Кузнецова'], ['Ержанов', 'Ержанова'],
  ['Мухамеджанов', 'Мухамеджанова'], ['Есенов', 'Есенова'], ['Утегенов', 'Утегенова'], ['Попов', 'Попова'],
  ['Сулейменов', 'Сулейменова'], ['Бектуров', 'Бектурова'], ['Кенжебаев', 'Кенжебаева'], ['Шайхин', 'Шайхина'], ['Пак', 'Пак'],
]

function die(where, error) {
  console.error(`Ошибка (${where}):`, error.message)
  process.exit(1)
}
// хорошо перемешивающий хэш строки: одинаковый вход — одинаковый результат при каждом запуске
function hash(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16
  return h >>> 0
}
const chance = (s) => (hash(s) % 10000) / 10000 // 0…1
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20261110)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const usedNames = new Set(Object.values(STUDENTS).flat())
function fakePerson() {
  for (;;) {
    const female = rand() < 0.5
    const [m, f] = pick(SURNAMES)
    const name = `${female ? pick(F_FIRST) : pick(M_FIRST)} ${female ? f : m}`
    if (!usedNames.has(name)) { usedNames.add(name); return { name, femaleSurname: f } }
  }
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
async function bulk(table, rows, onConflict, label) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from(table).upsert(rows.slice(i, i + 500), { onConflict, ignoreDuplicates: true, defaultToNull: false })
    if (error) die(label || table, error)
  }
}

// текущий учебный год (с сентября)
const yearNow = (() => { const d = new Date(); return d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1 })()

// 1. группы и предметы
const groupId = {}
for (const g of GROUPS) {
  // старая база с группами A-1…: переименовываем, а не создаём дубли (всё же лучше supabase db reset)
  const { data: old } = await sb.from('groups').select('id').eq('name', g).maybeSingle()
  if (old) await sb.from('groups').update({ name: GROUP_NAME[g] }).eq('id', old.id)
  groupId[g] = await ensureByName('groups', GROUP_NAME[g])
  const { error } = await sb.from('groups').update({ course: GROUP_COURSE[g] }).eq('id', groupId[g])
  if (error) die('groups.course (примените миграцию 20261115000001)', error)
}
const subjectId = {}
for (const s of SUBJECTS) subjectId[s] = await ensureByName('subjects', s)

// 2. пользователи
const teacherIds = []
for (const t of TEACHERS) teacherIds.push(await ensureUser(t.email, t.name, { role: 'teacher' }))
for (const o of OTHERS) await ensureUser(o.email, o.name, { role: o.role })
log('сотрудники готовы')

const students = []
let n = 0
for (const g of GROUPS) {
  for (const name of STUDENTS[g]) {
    n++
    const id = await ensureUser(`student${n}@demo.kz`, name, { role: 'student', group_id: groupId[g] })
    students.push({ id, group: g, name })
  }
}
// остальные студенты: student13@demo.kz и дальше; у каждого третьего — родитель в портале
const parents = []
for (const g of GROUPS) {
  while (students.filter((s) => s.group === g).length < GROUP_SIZE) {
    n++
    const p = fakePerson()
    const id = await ensureUser(`student${n}@demo.kz`, p.name, { role: 'student', group_id: groupId[g] })
    students.push({ id, group: g, name: p.name })
    if (n % 3 === 0) parents.push({ child: id, name: `${pick(F_FIRST)} ${p.femaleSurname} (родитель)` })
  }
}
await ensureUser('parent@demo.kz', 'Асель Серікова (родитель)', { role: 'parent', child_id: students[0].id })
for (const [i, p] of parents.entries()) await ensureUser(`parent${i + 2}@demo.kz`, p.name, { role: 'parent', child_id: p.child })
log(`студентов: ${students.length}, родителей: ${parents.length + 1}`)

// «характер» студента: средний уровень, частота пропусков и тренд за семестр — от имени, поэтому повторяемо
for (const s of students) {
  const r = hash('lvl' + s.name) % 100
  s.base = r < 15 ? 86 + (r % 10) : r < 75 ? 68 + (r % 16) : 52 + (r % 15)
  s.miss = s.base >= 86 ? 0.02 : s.base >= 68 ? 0.05 : 0.12
  s.trend = (hash('tr' + s.name) % 11) - 5
}
// student1 (ребёнок демо-родителя): хорошистка, но с «проседающим» предметом — есть о чём спросить
Object.assign(students[0], { base: 82, miss: 0.04, trend: 3 })
// последний студент БК-121 — слабый: на странице ВСК у него допуск ниже 50, экзамен поставить нельзя
Object.assign(students.filter((s) => s.group === 'A-1').at(-1), { base: 44, miss: 0.2, trend: -3 })
const subjAdj = (s, subject) => (s === students[0] && subject === 'Математика') ? -14 : (hash(s.name + subject) % 17) - 8

// старосты: первый студент каждой группы может вызвать медсестру
for (const g of GROUPS) {
  const first = students.find((s) => s.group === g)
  await sb.from('profiles').update({ is_group_monitor: true }).eq('id', first.id)
}
// классные руководители: teacher1…teacher4
for (let i = 0; i < GROUPS.length; i++) {
  await sb.from('groups').update({ homeroom_teacher_id: teacherIds[i] }).eq('id', groupId[GROUPS[i]])
}

// 3. назначения: каждый преподаватель ведёт свой предмет во всех группах
const assigns = []
const assignOf = {} // assignOf[group][teacherIndex]
for (const g of GROUPS) {
  assignOf[g] = []
  for (const [ti, t] of TEACHERS.entries()) {
    let { data: ts } = await sb.from('teacher_subjects').select('id')
      .eq('teacher_id', teacherIds[ti]).eq('subject_id', subjectId[t.subject]).eq('group_id', groupId[g]).maybeSingle()
    if (!ts) {
      const ins = await sb.from('teacher_subjects')
        .insert({ teacher_id: teacherIds[ti], subject_id: subjectId[t.subject], group_id: groupId[g] }).select('id').single()
      if (ins.error) die('teacher_subjects', ins.error)
      ts = ins.data
    }
    const a = { id: ts.id, teacher: teacherIds[ti], subject: subjectId[t.subject], subjectName: t.subject, group: g, ti }
    assigns.push(a)
    assignOf[g][ti] = a
  }
}

// расписание на неделю без накладок: у преподавателя одна группа за раз, у группы предмет не дважды в день
function buildTimetable() {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const r = rng(1000 + attempt)
    const left = GROUPS.map(() => TEACHERS.map((t) => t.perWeek))
    const grid = GROUPS.map(() => [])
    let ok = true
    for (let slot = 0; slot < 15 && ok; slot++) {
      const day = Math.floor(slot / 3)
      const busy = new Set()
      const order = GROUPS.map((_, i) => i).sort(() => r() - 0.5)
      for (const g of order) {
        const today = grid[g].slice(day * 3, slot)
        const cand = TEACHERS.map((_, ti) => ti).filter((ti) => left[g][ti] > 0 && !busy.has(ti) && !today.includes(ti))
        if (!cand.length) { ok = false; break }
        const best = Math.max(...cand.map((ti) => left[g][ti]))
        const top = cand.filter((ti) => left[g][ti] === best)
        const ti = top[Math.floor(r() * top.length)]
        grid[g][slot] = ti
        left[g][ti]--
        busy.add(ti)
      }
    }
    if (ok) return grid
  }
  throw new Error('не удалось составить расписание')
}
const grid = buildTimetable()
let lessonsSkipped = 0
for (const [gi, g] of GROUPS.entries()) {
  for (let slot = 0; slot < 15; slot++) {
    const a = assignOf[g][grid[gi][slot]]
    const day = Math.floor(slot / 3) + 1
    for (const [start, end] of PAIRS[slot % 3]) {
      const { data: ex } = await sb.from('lessons').select('id').eq('teacher_subject_id', a.id).eq('day_of_week', day).eq('start_time', start).maybeSingle()
      if (ex) continue
      const { error } = await sb.from('lessons').insert({ teacher_subject_id: a.id, day_of_week: day, start_time: start, end_time: end, room: TEACHERS[a.ti].room })
      if (error) { if (error.code === '23P01') lessonsSkipped++; else die('lessons', error) }
    }
  }
}
log('расписание составлено' + (lessonsSkipped ? ` (пропущено из-за старых уроков: ${lessonsSkipped} — сделайте supabase db reset)` : ''))

// уроки «через неделю» у БК-121: 7-й урок во вторник и четверг — по нечётным неделям один предмет, по чётным другой.
// Берём предметы, которых у группы в этот день ещё нет. В 13:50 других уроков нет — накладок не будет.
// Чётность — как в базе (public.week_parity) и в src/lib/weekParity.ts: 1-я (нечётная) неделя — та, где 1 сентября.
function weekParity(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number)
  const sept1 = Date.UTC(m >= 9 ? y : y - 1, 8, 1)
  const monday = sept1 - ((new Date(sept1).getUTCDay() + 6) % 7) * DAY
  const n = Math.floor((Date.UTC(y, m - 1, d) - monday) / DAY / 7) + 1
  return n % 2 === 1 ? 'odd' : 'even'
}
const ALT = [] // { group, day, week, a }
{
  const g = GROUPS[0]
  const [start, end] = ['13:50', '14:35'] // 7-й урок из src/lib/bells.ts
  for (const [k, day] of [2, 4].entries()) {
    const today = grid[0].slice((day - 1) * 3, day * 3)
    const free = TEACHERS.map((_, ti) => ti).filter((ti) => !today.includes(ti) && TEACHERS[ti].room !== 'Спортзал')
    const pair = [free[(k * 2) % free.length], free[(k * 2 + 1) % free.length]]
    for (const [wi, week] of ['odd', 'even'].entries()) {
      const a = assignOf[g][pair[wi]]
      ALT.push({ group: g, day, week, a })
      const { data: ex } = await sb.from('lessons').select('id').eq('teacher_subject_id', a.id).eq('day_of_week', day).eq('start_time', start).maybeSingle()
      if (ex) continue
      const { error } = await sb.from('lessons').insert({ teacher_subject_id: a.id, day_of_week: day, start_time: start, end_time: end, room: TEACHERS[a.ti].room, week_type: week })
      if (error) { if (error.code === '23P01') lessonsSkipped++; else die('lessons (через неделю; примените миграцию 20261115000001)', error) }
    }
  }
  log(`уроки через неделю: ${ALT.map((x) => `${['', 'пн', 'вт', 'ср', 'чт', 'пт'][x.day]} ${x.week === 'odd' ? 'нечёт' : 'чёт'} — ${x.a.subjectName}`).join(', ')}`)
}

// тип оценки за урок — один на всю группу в этот день (как колонка в журнале)
const LAB_SUBJECTS = ['Информатика', 'Базы данных', 'Веб-программирование']
function lessonKind(subject, date) {
  const r = chance('kd' + subject + date)
  const md = date.slice(5)
  if ((md >= '10-24' && md <= '10-31') || (md >= '12-18' && md <= '12-28')) return r < 0.5 ? 'midterm' : 'current' // рубежный контроль в конце ВСК
  if (LAB_SUBJECTS.includes(subject) && r < 0.3) return 'lab'
  if (r < 0.15) return 'practical'
  if (r < 0.22) return 'control'
  if (r < 0.32) return 'oral'
  return 'current'
}

// 4. оценки и посещаемость с 1 сентября по вчерашний день — строго по расписанию
const days = []
for (let t = Date.parse(`${yearNow}-09-01T00:00:00Z`); t < Date.parse(ymd(Date.now()) + 'T00:00:00Z'); t += DAY) {
  const wd = new Date(t).getUTCDay()
  if (wd >= 1 && wd <= 5) days.push({ date: ymd(t), wd })
}
const att = []
const grd = []
for (const [di, { date, wd }] of days.entries()) {
  const progress = days.length > 1 ? di / (days.length - 1) : 1 // 0 в начале семестра, 1 сейчас
  const parity = weekParity(date)
  for (const [gi, g] of GROUPS.entries()) {
    // уроки дня: три «пары» по расписанию + уроки через неделю, если неделя подходит
    const todays = [0, 1, 2].map((p) => assignOf[g][grid[gi][(wd - 1) * 3 + p]])
      .concat(ALT.filter((x) => x.group === g && x.day === wd && x.week === parity).map((x) => x.a))
    for (const a of todays) {
      for (const s of students.filter((x) => x.group === g)) {
        const k = s.name + a.subjectName + date
        const r = chance('a' + k)
        const status = r < s.miss ? 'absent' : r < s.miss + 0.04 ? 'late' : 'present'
        att.push({ student_id: s.id, subject_id: a.subject, group_id: groupId[g], teacher_id: a.teacher, lesson_date: date, status })
        // оценку на уроке получает примерно треть присутствующих
        if (status !== 'absent' && chance('g' + k) < 0.33) {
          const noise = (chance('n' + k) - 0.5) * 20
          grd.push({
            student_id: s.id, subject_id: a.subject, teacher_id: a.teacher, group_id: groupId[g], lesson_date: date,
            value: clamp(s.base + subjAdj(s, a.subjectName) + s.trend * (progress - 0.5) * 2 + noise, 35, 100),
            kind: lessonKind(a.subjectName, date),
          })
        }
      }
    }
  }
}
await bulk('attendance', att, 'student_id,subject_id,group_id,lesson_date', 'attendance')
await bulk('grades', grd, 'student_id,subject_id,group_id,lesson_date', 'grades')
log(`посещаемость: ${att.length}, оценок: ${grd.length}`)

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
  // формат рубежного контроля — у каждого предмета свой, чтобы на показе были видны все четыре
  const FORMATS = ['test', 'written', 'oral', 'project']
  for (const [ai, as] of assigns.filter((x) => x.group === 'A-1').slice(0, 4).entries()) {
    const { data: ex } = await sb.from('assessments').select('id').eq('subject_id', as.subject).eq('group_id', groupId['A-1']).eq('academic_year', year).eq('semester', sem).limit(1)
    if (ex?.length) continue
    const WORKS = [
      { vsk: 1, kind: 'srs', title: 'Реферат по теме раздела', due_date: d(m1, 5) },
      { vsk: 1, kind: 'sros', title: 'Мини-проект в командах', due_date: d(m1, 15), team_work: true },
      { vsk: 1, kind: 'vsk', title: 'Рубежная контрольная №1', due_date: d(m1, 20), format: FORMATS[ai % 4] }, // 7–8 неделя
      { vsk: 2, kind: 'srs', title: 'Задачи для самостоятельного решения', due_date: d(m2, 3) },
      { vsk: 2, kind: 'sros', title: 'Защита группового проекта', due_date: d(m2, 5), team_work: true },
      { vsk: 2, kind: 'vsk', title: 'Рубежная контрольная №2', due_date: d(m2, 10), format: FORMATS[(ai + 1) % 4] }, // 14–15 неделя
    ]
    const { data: rows, error } = await sb.from('assessments').insert(WORKS.map((w) => ({ team_work: false, ...w, subject_id: as.subject, group_id: groupId['A-1'], teacher_id: as.teacher, academic_year: year, semester: sem })))
      .select('id, vsk, kind, team_work')
    if (error) die('assessments', error)
    const sc = []
    for (const w of rows.filter((r) => r.vsk === 1)) {
      // последний студент группы — слабые баллы: на показе видно «не допущен к экзамену»
      const low = (i) => i === a1.length - 1
      a1.forEach((st, i) => sc.push({ assessment_id: w.id, student_id: st.id, value: low(i) ? 25 + ((w.kind.length * 7) % 15) : 55 + ((i * 17 + w.kind.length * 11) % 45), team: w.team_work ? (i % 2) + 1 : null }))
    }
    if (sc.length) { const r = await sb.from('assessment_scores').insert(sc); if (r.error) die('assessment_scores', r.error) }
  }
  // старые контрольные без формата (база до миграции 20261115000002) — пусть будет письменная
  await sb.from('assessments').update({ format: 'written' }).eq('kind', 'vsk').is('format', null)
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
    held_on: new Date(Date.now() - (t.daysAgo - 1) * DAY).toISOString().slice(0, 10), title: t.title, attended: GROUP_SIZE - 2 - ti, report,
  }, { onConflict: 'topic_id,group_id', ignoreDuplicates: true })
  if (error && !/duplicate|ON CONFLICT/.test(error.message)) die('curator_hours', error)
}
const caseStudent = students.filter((st) => st.group === 'B-1').sort((a, b) => a.base - b.base)[0]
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
  // defaultToNull: false — пропущенные в части строк поля берут значение по умолчанию, а не null
  const { error } = await sb.from(table).insert(rows, { defaultToNull: false })
  if (error) die(label || table, error)
}
const byEmail = async (email) => (await sb.from('profile_private').select('id').eq('email', email).maybeSingle()).data?.id
const nurseId = await byEmail('nurse@demo.kz')
const socialId = await byEmail('social@demo.kz')
const smmId = await byEmail('smm@demo.kz')
const adminDemoId = await byEmail('admin@demo.kz')

// домашние задания: по три на предмет и группу — давнее (всё оценено), недавнее (часть ждёт проверки) и будущее
const HW = {
  'Математика': ['Решить задачи №12–20 на производную', 'Контрольные вопросы по интегралам', 'Типовой расчёт: пределы функций'],
  'Информатика': ['Реализовать две сортировки и сравнить время', 'Блок-схема и программа по своему варианту', 'Тест: системы счисления'],
  'Базы данных': ['ER-диаграмма для библиотеки колледжа', '10 SQL-запросов с JOIN', 'Нормализация таблицы до 3НФ'],
  'Веб-программирование': ['Вёрстка лендинга по макету', 'Форма регистрации с проверкой на JS', 'Адаптивная галерея на CSS Grid'],
  'Английский язык': ['Essay: My future profession (150 words)', 'Vocabulary, Unit 5 + exercises', 'Presentation: an IT company I admire'],
  'Физкультура': ['Реферат: режим дня студента-спортсмена', 'Комплекс утренней зарядки (видео до 1 минуты)', 'Подготовка к нормативу: челночный бег'],
  'Казахский язык': ['Мәтінді оқып, сұрақтарға жауап беру', 'Эссе: «Менің колледжім»', 'Сөздік диктантқа дайындық'],
  'История Казахстана': ['Конспект: Казахское ханство', 'Хронологическая таблица XVIII века', 'Доклад о выдающейся личности'],
}
const ANSWERS = ['Готово, файл во вложении.', 'Сделал(а) всё, кроме последнего пункта — не понял(а) условие.', 'Отправляю работу, проверьте, пожалуйста.', 'Выполнено.']
const FEEDBACK = ['Хорошая работа, обратите внимание на оформление.', 'Отлично! Всё верно.', 'Есть ошибки в 2-м задании, разберём на паре.', 'Неплохо, но не хватает выводов.', 'Аккуратно и по делу 👍']
const hwRows = []
const hwMeta = []
for (const a of assigns) {
  const titles = HW[a.subjectName]
  const shift = hash(a.group + a.subjectName) % 3 // чтобы сроки у групп не совпадали день в день
  const plan = [-(16 + shift), -(3 + shift), 2 + shift]
  for (const [k, offset] of plan.entries()) {
    const title = titles[k]
    const due = Date.parse(ymd(Date.now() + offset * DAY) + 'T18:00:00Z') // 23:00 по Алматы
    const { data: ex } = await sb.from('homework').select('id').eq('teacher_id', a.teacher).eq('subject_id', a.subject).eq('group_id', groupId[a.group]).eq('title', title).maybeSingle()
    if (ex) continue
    hwRows.push({
      teacher_id: a.teacher, subject_id: a.subject, group_id: groupId[a.group], title, due_at: iso(due),
      description: 'Сдать в портале: текстом или файлом. Вопросы — в личные сообщения преподавателю.',
      created_at: iso(due - 7 * DAY),
    })
    hwMeta.push({ a, due, k })
  }
}
if (hwRows.length) {
  const { data: ins, error } = await sb.from('homework').insert(hwRows).select('id')
  if (error) die('homework', error)
  const subs = []
  ins.forEach(({ id }, i) => {
    const { a, due, k } = hwMeta[i]
    for (const s of students.filter((x) => x.group === a.group)) {
      const key = id + s.name
      const willSubmit = chance('hs' + key) < (s.base >= 86 ? 0.97 : s.base >= 68 ? 0.88 : 0.62)
      if (k === 2) {
        // будущее задание: сильные сдают заранее
        if (s.base >= 80 && chance('early' + key) < 0.35) {
          subs.push({ homework_id: id, student_id: s.id, answer_text: ANSWERS[hash(key) % ANSWERS.length], status: 'submitted', submitted_at: iso(Date.now() - 3 * 3600000) })
        }
        continue
      }
      if (!willSubmit) continue
      const graded = k === 0 || chance('gr' + key) < 0.6
      const submittedAt = due - (1 + (hash('t' + key) % 3)) * DAY + (hash('h' + key) % 20) * 3600000
      subs.push({
        homework_id: id, student_id: s.id, answer_text: ANSWERS[hash(key) % ANSWERS.length],
        status: graded ? 'graded' : 'submitted',
        grade: graded ? clamp(s.base + subjAdj(s, a.subjectName) + (chance('v' + key) - 0.5) * 16, 40, 100) : null,
        feedback: graded ? FEEDBACK[hash('f' + key) % FEEDBACK.length] : null,
        submitted_at: iso(Math.min(submittedAt, Date.now() - 3600000)),
        graded_at: graded ? iso(Math.min(due + 2 * DAY, Date.now() - 1800000)) : null,
      })
    }
  })
  await bulk('homework_submissions', subs, 'homework_id,student_id', 'homework_submissions')
  log(`домашних заданий: ${hwRows.length}, сданных работ: ${subs.length}`)
}

// похвалы от кураторов
const KINDS = ['great_week', 'excellent_work', 'keep_it_up', 'visible_progress', 'team_player', 'perfect_focus']
await once('praises', (q) => q, students.filter((_, i) => i % 2 === 0).map((s, i) => ({
  student_id: s.id, sender_id: teacherIds[GROUPS.indexOf(s.group)], kind: KINDS[i % KINDS.length],
  comment: ['Отлично выступил(а) на паре!', 'Помог(ла) одногруппникам с заданием', 'Заметный рост за месяц', null][i % 4],
  created_at: iso(Date.now() - (i + 1) * DAY),
})), 'praises')

// итоговые за текущий семестр не ставим: он ещё идёт, а после итоговой журнал закрывается (правило оценок).
// Итоговые, долги и пересдачи — за прошлый учебный год (ниже).

// зачётка: прошлый учебный год (оба семестра + экзамен) — немного долгов, одна сданная и одна назначенная пересдача
{
  const prev = yearNow - 1
  const { count } = await sb.from('final_grades').select('id', { count: 'exact', head: true }).eq('academic_year', prev)
  if (!count) {
    const rows = []
    for (const a of assigns) for (const s of students.filter((x) => x.group === a.group)) for (const sem of [1, 2]) {
      let v = clamp(s.base + subjAdj(s, a.subjectName) + (hash(`fg${prev}${sem}${s.name}${a.subjectName}`) % 11) - 6, 30, 100)
      if (v >= 48 && v < 50) v = 50 // долгов немного — как в жизни
      const b = { student_id: s.id, subject_id: a.subject, group_id: groupId[a.group], teacher_id: a.teacher, academic_year: prev, period_number: sem }
      rows.push({ ...b, period_type: 'semester', value: v })
      rows.push({ ...b, period_type: 'exam', value: clamp(v + (hash(`ex${sem}${s.name}${a.subjectName}`) % 11) - 5, 25, 100) })
    }
    await bulk('final_grades', rows, 'student_id,subject_id,group_id,academic_year,period_type,period_number', 'final_grades прошлый год')
    const debts = rows.filter((r) => r.period_type === 'semester' && r.value < 50)
    const key = (r) => ({ student_id: r.student_id, subject_id: r.subject_id, group_id: r.group_id, academic_year: prev, semester: r.period_number })
    if (debts[0]) {
      // сдал с первой попытки: в зачётке новая оценка, исходная — в истории пересдачи
      const r = debts[0]
      const { error } = await sb.from('retakes').insert({ ...key(r), attempt: 1, original_value: r.value, status: 'passed', result_value: 63,
        scheduled_at: iso(Date.now() - 30 * DAY), room: '210', examiner_id: r.teacher_id, issued_by: r.teacher_id, closed_by: r.teacher_id, closed_at: iso(Date.now() - 30 * DAY) })
      if (error) die('retakes', error)
      await sb.from('final_grades').update({ value: 63 }).match({ student_id: r.student_id, subject_id: r.subject_id, academic_year: prev, period_type: 'semester', period_number: r.period_number })
    }
    if (debts[1]) {
      // первая попытка не сдана, вторая назначена через 3 дня
      const r = debts[1]
      const at = new Date(Date.now() + 3 * DAY); at.setUTCHours(9, 0, 0, 0) // 14:00 по Алматы
      const { error } = await sb.from('retakes').insert([
        { ...key(r), attempt: 1, original_value: r.value, status: 'failed', result_value: 42, scheduled_at: iso(Date.now() - 20 * DAY), room: '210',
          examiner_id: r.teacher_id, issued_by: r.teacher_id, closed_by: r.teacher_id, closed_at: iso(Date.now() - 20 * DAY) },
        { ...key(r), attempt: 2, original_value: r.value, status: 'assigned', scheduled_at: at.toISOString(), room: '210', examiner_id: r.teacher_id, issued_by: r.teacher_id },
      ])
      if (error) die('retakes', error)
    }
    log(`зачётка: прошлый учебный год, долгов ${debts.length}`)
  }
}

// отработки: часть пропусков за последний месяц уже отработана (принял преподаватель предмета)
{
  const { count } = await sb.from('attendance').select('id', { count: 'exact', head: true }).not('made_up_at', 'is', null)
  if (!count) {
    const { data: abs } = await sb.from('attendance').select('id, teacher_id, lesson_date').eq('status', 'absent').gte('lesson_date', ymd(Date.now() - 30 * DAY)).order('lesson_date').limit(400)
    const NOTES = ['Реферат по теме занятия', 'Устный опрос по пропущенной теме', 'Решил(а) задачи из конспекта', null]
    let k = 0
    for (const [i, a] of (abs ?? []).entries()) {
      if (i % 3 !== 0) continue
      const { error } = await sb.from('attendance').update({ made_up_at: iso(Date.parse(a.lesson_date) + 3 * DAY), made_up_by: a.teacher_id, makeup_note: NOTES[i % NOTES.length] }).eq('id', a.id)
      if (error) die('отработки', error)
      k++
    }
    log(`отработки: отмечено ${k}`)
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

// общие чаты групп (ведёт классный руководитель) и личная переписка
const CHAT = [
  ['t', 'Доброе утро! Напоминаю: завтра первая пара в {room}, не опаздываем.'],
  [1, 'Спасибо! А ноутбуки брать?'],
  ['t', 'Да, у кого есть. Остальным выдадим в кабинете.'],
  [0, 'Принято 👍 Напомню всем перед парой.'],
  [2, 'А домашку по базам данных до какого числа?'],
  ['t', 'Срок указан в портале, в разделе «Домашние задания». Загружайте туда, не в чат 🙂'],
  [3, '🙏'],
  [5, 'Кто-нибудь сфоткал расписание на следующую неделю?'],
  [0, 'Оно в портале во вкладке «Расписание», там всегда актуальное.'],
]
for (const [gi, g] of GROUPS.entries()) {
  const name = `${GROUP_NAME[g]} · общий чат`
  const { data: exCh } = await sb.from('channels').select('id').eq('name', name).maybeSingle()
  if (exCh) continue
  const curator = teacherIds[gi]
  const ins = await sb.from('channels').insert({ name, type: 'custom', group_id: groupId[g], created_by: curator, description: 'Объявления и вопросы группы' }).select('id').single()
  if (ins.error) die('channels', ins.error)
  const chId = ins.data.id
  const grp = students.filter((s) => s.group === g)
  await sb.from('channel_members').insert([curator, ...grp.map((s) => s.id)].map((user_id) => ({ channel_id: chId, user_id })))
  const msgs = CHAT.slice(0, 6 + (gi % 4)).map(([who, text], i, arr) => ({
    channel_id: chId, sender_id: who === 't' ? curator : grp[who].id,
    content: text.replace('{room}', TEACHERS[gi].room), created_at: iso(Date.now() - (arr.length - i) * 17 * 60000 - gi * 3600000),
  }))
  const { error } = await sb.from('messages').insert(msgs)
  if (error) die('messages', error)
}
{
  const parentId = await byEmail('parent@demo.kz')
  const { count } = await sb.from('direct_messages').select('id', { count: 'exact', head: true }).eq('sender_id', parentId)
  if (!count && parentId) {
    const H = 3600000
    const dms = [
      { sender_id: parentId, recipient_id: teacherIds[0], content: 'Здравствуйте! Как Аружан справляется с математикой? Дома говорит, что всё нормально.', created_at: iso(Date.now() - 26 * H), read_at: iso(Date.now() - 25 * H), delivered_at: iso(Date.now() - 26 * H) },
      { sender_id: teacherIds[0], recipient_id: parentId, content: 'Здравствуйте! По остальным предметам у неё хорошо, а по математике в последний месяц оценки ниже 70. Предлагаю ей прийти на консультацию в четверг после пар.', created_at: iso(Date.now() - 24 * H), read_at: iso(Date.now() - 23 * H), delivered_at: iso(Date.now() - 24 * H) },
      { sender_id: parentId, recipient_id: teacherIds[0], content: 'Спасибо, что сказали! Обязательно придёт.', created_at: iso(Date.now() - 23 * H), read_at: iso(Date.now() - 22 * H), delivered_at: iso(Date.now() - 23 * H) },
      { sender_id: students[1].id, recipient_id: teacherIds[1], content: 'Ержан Сабитович, можно сдать практическую завтра? Сегодня был у врача.', created_at: iso(Date.now() - 5 * H), read_at: iso(Date.now() - 4 * H), delivered_at: iso(Date.now() - 5 * H) },
      { sender_id: teacherIds[1], recipient_id: students[1].id, content: 'Можно, до 18:00. Выздоравливай!', created_at: iso(Date.now() - 4 * H), delivered_at: iso(Date.now() - 4 * H) },
      { sender_id: students[20].id, recipient_id: teacherIds[2], content: 'Здравствуйте! В задании про JOIN нужно использовать только наши таблицы или можно свои?', created_at: iso(Date.now() - 2 * H), delivered_at: iso(Date.now() - 2 * H) },
    ]
    const { error } = await sb.from('direct_messages').insert(dms)
    if (error) die('direct_messages', error)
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
// 10. Больше жизни для показа: анонсы, вызовы медсестры, справки, обращения к психологу
const psychId = await byEmail('psychologist@demo.kz')
const educatorId = await byEmail('educator@demo.kz')
const directorId = await byEmail('director@demo.kz')
const weakest = [...students].sort((a, b) => a.base - b.base)

// анонсы: ещё несколько опубликованных и один на проверке у SMM
if (smmId) {
  const ANN = [
    { author_id: educatorId, title: 'Осенний кубок по мини-футболу', emoji: '⚽', audience: 'students', status: 'published', daysAgo: 3,
      body: 'Собираем команды от групп до пятницы: 6 игроков + запасной. Заявки — куратору или заместителю по воспитательной работе.' },
    { author_id: directorId, title: 'Родительское собрание 3 курса', emoji: '👨‍👩‍👧', audience: 'parents', status: 'published', daysAgo: 6,
      body: 'В четверг в 18:30 в актовом зале. Обсудим практику, итоговую аттестацию и трудоустройство выпускников.' },
    { author_id: teacherIds[3], title: 'Хакатон «Цифровой колледж»', emoji: '💻', audience: 'students', status: 'pending', daysAgo: 0,
      body: 'Команды по 3–4 человека, 24 часа, призы от партнёров. Темы: сервисы для студентов и преподавателей.' },
  ]
  for (const a of ANN) {
    const { data: ex } = await sb.from('announcements').select('id').eq('title', a.title).maybeSingle()
    if (ex || !a.author_id) continue
    const at = Date.now() - a.daysAgo * DAY
    const pub = a.status === 'published'
    const { error } = await sb.from('announcements').insert({
      author_id: a.author_id, title: a.title, emoji: a.emoji, audience: a.audience, status: a.status, body: a.body, created_at: iso(at - 3600000),
      reviewed_by: pub ? smmId : null, reviewed_at: pub ? iso(at) : null, published_at: pub ? iso(at) : null,
    })
    if (error) die('announcements', error)
  }
}

// вызовы медсестры за последние недели (все закрыты — новый можно создать вживую на защите)
if (nurseId) {
  const { count } = await sb.from('help_calls').select('id', { count: 'exact', head: true })
  if ((count || 0) < 3) {
    const CALLS = [
      { by: teacherIds[5], room: 'Спортзал', kind: 'injury', note: 'Подвернул ногу на разминке', outcome: 'Наложила эластичный бинт, лёд. Сообщили родителям.', daysAgo: 4 },
      { by: students.find((s) => s.group === 'A-2').id, group: 'A-2', room: '305', kind: 'allergy', note: 'Сыпь и чешутся глаза', outcome: 'Дала антигистаминное, отпустила домой с сопровождением.', daysAgo: 9 },
      { by: teacherIds[0], room: '101', kind: 'other', note: 'Сильно идёт кровь из носа', outcome: 'Остановили кровотечение, через 20 минут вернулся на пару.', daysAgo: 15 },
    ]
    const rows = CALLS.map((c) => {
      const t = Date.now() - c.daysAgo * DAY - 4 * 3600000
      return { created_by: c.by, group_id: c.group ? groupId[c.group] : null, room: c.room, kind: c.kind, note: c.note, status: 'closed', accepted_by: nurseId, outcome: c.outcome,
        created_at: iso(t), accepted_at: iso(t + 60000), arrived_at: iso(t + 240000), closed_at: iso(t + 1500000) }
    })
    const { error } = await sb.from('help_calls').insert(rows)
    if (error) die('help_calls', error)
  }
}

// медицинские справки: картинка-заглушка «справка» (PNG рисуем сами, без библиотек)
function certPng(w = 480, h = 640) {
  const crcT = Array.from({ length: 256 }, (_, k) => { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    for (let x = 0; x < w; x++) {
      let c = [250, 250, 246] // бумага
      if (y < 70) c = [214, 230, 245] // шапка бланка
      else if (y > 110 && y < 470 && x > 40 && x < w - 40 && (y - 110) % 34 < 2) c = [190, 190, 190] // строки
      const dx = x - 360, dy = y - 545, r = Math.sqrt(dx * dx + dy * dy)
      if (r > 44 && r < 52) c = [70, 110, 200] // печать
      if (y > 560 && y < 563 && x > 50 && x < 220) c = [60, 60, 60] // подпись
      raw.set(c, y * (w * 3 + 1) + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
if (nurseId) {
  const { count } = await sb.from('med_certificates').select('id', { count: 'exact', head: true })
  if (!count) {
    const png = certPng()
    const CERTS = [
      { s: weakest[0], status: 'approved', note: 'ОРВИ', ago: 12 },
      { s: weakest[3], status: 'approved', note: null, ago: 20 },
      { s: weakest[6], status: 'rejected', note: 'Справка из поликлиники', ago: 6, review: 'Фото нечитаемое, загрузите, пожалуйста, ещё раз.' },
      { s: weakest[1], status: 'pending', note: 'Болел 3 дня', ago: 0 },
      { s: students[0], status: 'pending', note: null, ago: 0, byParent: true },
    ]
    const parentDemo = await byEmail('parent@demo.kz')
    for (const [k, c] of CERTS.entries()) {
      // период справки — вокруг реального пропуска студента, чтобы одобрение было видно в посещаемости
      const { data: miss } = await sb.from('attendance').select('lesson_date').eq('student_id', c.s.id).eq('status', 'absent')
        .lte('lesson_date', ymd(Date.now() - c.ago * DAY)).order('lesson_date', { ascending: false }).limit(1)
      const center = miss?.[0]?.lesson_date ? Date.parse(miss[0].lesson_date + 'T00:00:00Z') : Date.now() - (c.ago + 2) * DAY
      const from = ymd(center - DAY), to = ymd(Math.min(center + DAY, Date.now() - DAY))
      const path = `${c.s.id}/demo-spravka-${k + 1}.png`
      const up = await sb.storage.from('medical').upload(path, png, { contentType: 'image/png', upsert: true })
      if (up.error) die('storage medical', up.error)
      const reviewed = c.status !== 'pending'
      let excused = 0
      if (c.status === 'approved') {
        const { data: upd } = await sb.from('attendance').update({ status: 'excused' }).eq('student_id', c.s.id).eq('status', 'absent')
          .gte('lesson_date', from).lte('lesson_date', to).select('id')
        excused = upd?.length || 0
      }
      const created = Date.now() - c.ago * DAY - 5 * 3600000
      const { error } = await sb.from('med_certificates').insert({
        student_id: c.s.id, uploaded_by: c.byParent && parentDemo ? parentDemo : c.s.id, date_from: from, date_to: to,
        storage_path: path, file_name: `spravka_${k + 1}.png`, note: c.note, status: c.status, excused_count: excused,
        reviewed_by: reviewed ? nurseId : null, reviewed_at: reviewed ? iso(created + 3 * 3600000) : null, review_note: c.review || null,
        created_at: iso(created),
      })
      if (error) die('med_certificates', error)
    }
    log('справки: 2 одобрены, 1 отклонена, 2 ждут проверки')
  }
}

// обращения к психологу (часть анонимные — психолог видит их без имени)
if (psychId) {
  const { count } = await sb.from('psych_requests').select('id', { count: 'exact', head: true })
  if (!count) {
    const H = 3600000
    const REQ = [
      { s: weakest[2], topic: 'stress', message: 'Перед контрольными не могу уснуть, всё время тревожно.', anonymous: true, status: 'new', ago: 5 * H },
      { s: students[7], topic: 'study', message: 'Не успеваю совмещать учёбу и подработку.', preferred: 'После 13:00', anonymous: false, status: 'scheduled', ago: 30 * H,
        slot_at: iso(Date.parse(ymd(Date.now() + 2 * DAY) + 'T09:00:00Z')), place: 'Кабинет 108' },
      { s: students[30], topic: 'relations', message: 'Конфликт в группе, не знаю, как себя вести.', anonymous: false, status: 'done', ago: 10 * DAY },
      { s: students[45], topic: 'family', message: null, anonymous: true, status: 'new', ago: 26 * H },
    ]
    for (const r of REQ) {
      const { data, error } = await sb.from('psych_requests').insert({
        student_id: r.s.id, topic: r.topic, message: r.message, preferred: r.preferred || null, anonymous: r.anonymous, status: r.status,
        slot_at: r.slot_at || null, place: r.place || null, created_at: iso(Date.now() - r.ago), updated_at: iso(Date.now() - r.ago + H),
      }).select('id').single()
      if (error) die('psych_requests', error)
      if (r.status === 'done') {
        await sb.from('psych_notes').insert({ request_id: data.id, author_id: psychId, note: 'Провели беседу, разобрали ситуацию. Договорились о повторной встрече через 2 недели.' })
      }
    }
  }
}

// 11. IT-техник: кабинеты с техникой, несколько заявок (с оценками) и одно объявление о сбое
const techId = await byEmail('tech@demo.kz')
if (techId) {
  const { count } = await sb.from('equipment').select('id', { count: 'exact', head: true })
  if (!count) {
    const ROOMS = [...new Set([...TEACHERS.map((x) => x.room), 'Актовый зал'])]
    const { error: re } = await sb.from('rooms').upsert(ROOMS.map((name) => ({ name, building: name === 'Спортзал' || name === 'Актовый зал' ? 'Корпус А' : name.startsWith('3') ? 'Корпус Б' : 'Корпус А' })), { onConflict: 'name', ignoreDuplicates: true })
    if (re) die('rooms', re)
    const { data: rs } = await sb.from('rooms').select('id, name')
    const roomId = Object.fromEntries((rs || []).map((r) => [r.name, r.id]))
    const EQ = []
    for (const name of ROOMS) {
      if (name === 'Спортзал') { EQ.push({ room_id: roomId[name], kind: 'audio', name: 'Колонка JBL PartyBox', status: 'ok' }); continue }
      EQ.push({ room_id: roomId[name], kind: 'projector', name: name === '205' ? 'Epson EB-X41' : 'BenQ MS560', inv_number: `PR-${name}`, status: name === '205' ? 'repair' : 'ok' })
      EQ.push({ room_id: roomId[name], kind: 'pc', name: 'ПК преподавателя (Lenovo)', inv_number: `PC-${name}`, status: 'ok' })
      if (name === '205' || name === '210' || name === '211') EQ.push({ room_id: roomId[name], kind: 'network', name: 'Wi-Fi точка TP-Link', status: name === '211' ? 'broken' : 'ok' })
    }
    EQ.push({ room_id: roomId['101'], kind: 'printer', name: 'HP LaserJet M211', inv_number: 'PRN-101', status: 'ok' })
    const { error: ee } = await sb.from('equipment').insert(EQ)
    if (ee) die('equipment', ee)
    const H = 3600000
    const TICKETS = [
      { by: teacherIds[1], room: '205', kind: 'projector', urgent: true, note: 'Нет изображения, лампа мигает', status: 'fixed', ago: 6 * DAY, fix: 25, outcome: 'Заменил лампу проектора', rating: 1 },
      { by: teacherIds[3], room: '211', kind: 'network', urgent: false, note: 'Wi-Fi пропадает каждые 10 минут', status: 'cannot_fix', ago: 3 * DAY, fix: 90, outcome: 'Точка доступа неисправна — заказали новую', rating: -1, rnote: 'Неделю без нормального интернета' },
      { by: teacherIds[0], room: '101', kind: 'printer', urgent: false, note: 'Замялась бумага', status: 'fixed', ago: 2 * DAY, fix: 15, outcome: 'Достал бумагу, почистил ролик', rating: 1 },
      { by: students.find((x) => x.group === 'A-2').id, group: 'A-2', room: '305', kind: 'audio', urgent: false, note: 'Не работают колонки', status: 'fixed', ago: DAY, fix: 20, outcome: 'Отошёл кабель', rating: null },
      { by: teacherIds[4], room: '305', kind: 'pc', urgent: true, note: 'Компьютер не включается, через 10 минут пара', status: 'new', ago: 0.2 * H, fix: null },
    ]
    const rows = TICKETS.map((x) => {
      const at = Date.now() - x.ago
      const closed = x.status === 'fixed' || x.status === 'cannot_fix'
      return {
        created_by: x.by, group_id: x.group ? groupId[x.group] : null, room: x.room, kind: x.kind, urgent: x.urgent, note: x.note, status: x.status,
        accepted_by: closed ? techId : null, accepted_at: closed ? iso(at + 4 * 60000) : null, arrived_at: closed ? iso(at + 9 * 60000) : null,
        closed_at: closed ? iso(at + x.fix * 60000) : null, outcome: x.outcome || null,
        rating: x.rating ?? null, rating_note: x.rnote || null, rated_at: x.rating ? iso(at + (x.fix + 30) * 60000) : null, created_at: iso(at),
      }
    })
    const { error: te } = await sb.from('tech_tickets').insert(rows)
    if (te) die('tech_tickets', te)
    const { error: ne } = await sb.from('tech_notices').insert({
      title: 'Wi-Fi в кабинете 211 работает с перебоями', area: 'Корпус А, 2 этаж', severity: 'warning',
      body: 'Ждём новую точку доступа. Пока подключайтесь к сети в коридоре.', created_by: techId,
    })
    if (ne) die('tech_notices', ne)
    log('IT: кабинеты, техника, 5 заявок и объявление о сбое')
  }
}

// 12. Сторис (живут 24 часа — для защиты перезапустите сид в тот же день)
{
  const { count } = await sb.from('stories').select('id', { count: 'exact', head: true })
  if (!count) {
    const { data: cinema } = await sb.from('events').select('id').eq('title', 'Кино-вечер на английском').maybeSingle()
    const H = 3600000
    const STORIES = [
      { author_id: educatorId, kind: 'text', bg: 'violet', caption: 'Через 3 дня — кино-вечер на английском 🎬 Записывайтесь, мест 30!', event_id: cinema?.id ?? null, ago: 5 * H },
      { author_id: smmId, kind: 'text', bg: 'sunset', caption: 'Субботник прошёл отлично — спасибо всем, кто пришёл! 🌳', ago: 3 * H },
      { author_id: smmId, kind: 'text', bg: 'ocean', caption: 'В субботу день открытых дверей. Приводите друзей! 🎓', ago: 1 * H },
      { author_id: educatorId, kind: 'text', bg: 'forest', caption: 'Турнир по волейболу: БК-121 в финале 🏐🔥', ago: 0.3 * H },
    ].filter((x) => x.author_id)
    const { data: rows, error } = await sb.from('stories').insert(STORIES.map(({ ago, ...x }) => ({
      ...x, created_at: iso(Date.now() - ago), expires_at: iso(Date.now() - ago + 24 * H),
    }))).select('id, author_id')
    if (error) die('stories', error)
    // часть студентов уже посмотрела и отреагировала — автору есть что показать в «Кто посмотрел»
    const views = []
    const reacts = []
    const EMO = ['❤️', '🔥', '👏', '🎉']
    for (const [i, st] of (rows || []).entries()) {
      for (const [k, s2] of students.slice(0, 30).entries()) {
        if ((k + i) % 3 === 0) continue
        views.push({ story_id: st.id, viewer_id: s2.id, viewed_at: iso(Date.now() - (k + 1) * 60000) })
        if ((k + i) % 4 === 0) reacts.push({ story_id: st.id, user_id: s2.id, emoji: EMO[(k + i) % EMO.length] })
      }
    }
    if (views.length) await bulk('story_views', views, 'story_id,viewer_id', 'story_views')
    if (reacts.length) await bulk('story_reactions', reacts, 'story_id,user_id', 'story_reactions')
    log(`сторис: ${rows?.length ?? 0}, просмотров: ${views.length}, реакций: ${reacts.length}`)
  }
}

// 12б. Портфолио, практика и вопросы по оценкам — новые разделы, чтобы на показе они не были пустыми.
//      Пишем от сервисной роли: триггеры-проверки пропускают служебные операции, поэтому поля
//      (кто подтвердил, снимок оценки и т. п.) заполняем сами — так, как их заполнила бы база.
{
  const todayMs = Date.parse(ymd(Date.now()) + 'T00:00:00Z')
  const weekdays = (fromMs, toMs) => {
    const out = []
    for (let t = fromMs; t <= toMs; t += DAY) { const wd = new Date(t).getUTCDay(); if (wd >= 1 && wd <= 5) out.push(t) }
    return out
  }
  const curatorOf = (s) => teacherIds[GROUPS.indexOf(s.group)]

  // --- портфолио: у первых 12 студентов по 1–3 достижения, большинство подтверждено куратором ---
  const { count: pfCount } = await sb.from('portfolio_items').select('id', { count: 'exact', head: true })
  if (!pfCount) {
    const PF = [
      { kind: 'certificate', title: 'Сертификат «Основы Python»', issuer: 'Онлайн-курс, 40 часов' },
      { kind: 'olympiad', title: 'Городская олимпиада по информатике — 2 место', issuer: 'Управление образования г. Алматы' },
      { kind: 'competition', title: 'Хакатон колледжей «Digital Almaty» — финалист', issuer: 'Оргкомитет хакатона' },
      { kind: 'project', title: 'Сайт для школьной библиотеки', issuer: 'Учебный проект', note: 'Сделал(а) каталог книг с поиском и бронированием.' },
      { kind: 'volunteer', title: 'Волонтёр на «Дне открытых дверей»', issuer: 'Колледж Narxoz' },
      { kind: 'course', title: 'Курс «Английский для IT», уровень B1', issuer: 'Языковой центр' },
      { kind: 'competition', title: 'Турнир по волейболу среди колледжей — 3 место', issuer: 'Спорткомитет' },
      { kind: 'other', title: 'Благодарственное письмо за помощь в организации праздника', issuer: 'Заместитель по воспитательной работе' },
    ]
    const rows = []
    for (const [i, s] of students.slice(0, 12).entries()) {
      const n = i === 0 ? 3 : 1 + (hash('pf' + s.name) % 3)
      for (let k = 0; k < n; k++) {
        const it = PF[(i * 3 + k) % PF.length]
        const issued = todayMs - (20 + ((i * 37 + k * 53) % 300)) * DAY
        // у student1 последнее достижение ещё ждёт подтверждения — видно, как это выглядит
        const verified = !(i === 0 && k === n - 1) && chance('pfv' + s.name + k) < 0.7
        rows.push({
          student_id: s.id, kind: it.kind, title: it.title, issuer: it.issuer, note: it.note ?? null, issued_on: ymd(issued),
          verified_by: verified ? curatorOf(s) : null, verified_at: verified ? iso(issued + 5 * DAY) : null,
          created_at: iso(issued + DAY),
        })
      }
    }
    const { error } = await sb.from('portfolio_items').insert(rows, { defaultToNull: false })
    if (error) die('portfolio_items', error)
    log(`портфолио: ${rows.length} достижений`)
  }

  // --- практика: производственная у ПО-321 идёт сейчас, учебная у БК-221 уже завершена с итогами ---
  const { count: prCount } = await sb.from('practices').select('id', { count: 'exact', head: true })
  if (!prCount) {
    const DIARY = [
      'Знакомство с командой и рабочим местом, настройка окружения разработки.',
      'Изучал(а) структуру проекта и правила оформления кода.',
      'Сверстал(а) страницу входа по макету, исправил(а) замечания наставника.',
      'Писал(а) запросы к базе данных для отчёта по заказам.',
      'Исправлял(а) ошибки из списка задач, разобрался(лась) с Git-ветками.',
      'Участвовал(а) в планёрке, сделал(а) форму обратной связи.',
      'Тестировал(а) приложение на телефоне, описал(а) найденные ошибки.',
      'Готовил(а) материалы для отчёта по практике.',
    ]
    const NOTES = ['Хорошо, но опишите подробнее, что именно сделали.', 'Отлично, так держать!', 'Не забудьте приложить скриншоты к отчёту.']

    // 1) идёт сейчас: началась 18 дней назад, закончится через 10 дней
    const p1Start = todayMs - 18 * DAY
    const { data: p1, error: e1 } = await sb.from('practices').insert({
      group_id: groupId['B-1'], kind: 'production', title: 'Производственная практика: разработка веб-приложения',
      description: 'Работа в команде разработчиков: вёрстка, база данных, тестирование. Каждый день — запись в дневнике.',
      company: 'ТОО «ДемоСофт»', starts_on: ymd(p1Start), ends_on: ymd(todayMs + 10 * DAY),
      supervisor_id: teacherIds[3], result_type: 'grade', created_by: teacherIds[3],
    }).select('id').single()
    if (e1) die('practices', e1)
    const { error: eS } = await sb.from('practice_sessions').insert([
      { practice_id: p1.id, on_date: ymd(p1Start), start_time: '09:00', kind: 'lesson', topic: 'Установочное занятие: цели, дневник, отчёт', place: 'Кабинет 211' },
      { practice_id: p1.id, on_date: ymd(todayMs - 7 * DAY), start_time: '14:00', kind: 'visit', topic: 'Посещение руководителем места практики', place: 'ТОО «ДемоСофт»' },
      { practice_id: p1.id, on_date: ymd(todayMs + 3 * DAY), start_time: '14:40', kind: 'consultation', topic: 'Консультация по отчёту', place: 'Кабинет 211' },
      { practice_id: p1.id, on_date: ymd(todayMs + 10 * DAY), start_time: '10:00', kind: 'credit', topic: 'Защита отчёта по практике', place: 'Кабинет 211' },
    ])
    if (eS) die('practice_sessions', eS)
    const entries = []
    for (const s of students.filter((x) => x.group === 'B-1')) {
      for (const [k, t] of weekdays(p1Start, todayMs - DAY).entries()) {
        if (chance('pe' + s.name + t) < s.miss * 2) continue // пропустил день — записи нет
        const noted = chance('pn' + s.name + t) < 0.15
        entries.push({
          practice_id: p1.id, student_id: s.id, on_date: ymd(t), content: DIARY[(k + hash(s.name)) % DIARY.length], hours: 6,
          supervisor_note: noted ? NOTES[hash(s.name + t) % NOTES.length] : null,
          noted_by: noted ? teacherIds[3] : null, noted_at: noted ? iso(t + 20 * 3600000) : null, created_at: iso(t + 17 * 3600000),
        })
      }
    }
    await bulk('practice_entries', entries, 'practice_id,student_id,on_date', 'practice_entries')

    // 2) завершена: учебная практика, 2 недели, закончилась месяц назад; итог — зачёт
    const p2Start = todayMs - 44 * DAY
    const p2End = todayMs - 31 * DAY
    const { data: p2, error: e2 } = await sb.from('practices').insert({
      group_id: groupId['A-2'], kind: 'educational', title: 'Учебная практика: основы программирования',
      description: 'Решение задач на компьютере, мини-проект в конце практики.',
      company: 'Колледж Narxoz, кабинет 205', starts_on: ymd(p2Start), ends_on: ymd(p2End),
      supervisor_id: teacherIds[1], result_type: 'credit', created_by: teacherIds[1],
    }).select('id').single()
    if (e2) die('practices', e2)
    const a2 = students.filter((x) => x.group === 'A-2')
    const entries2 = []
    for (const s of a2) {
      for (const [k, t] of weekdays(p2Start, p2End).entries()) {
        if (chance('pe2' + s.name + t) < s.miss * 2) continue
        entries2.push({ practice_id: p2.id, student_id: s.id, on_date: ymd(t), content: DIARY[(k + 1) % DIARY.length], hours: 4, created_at: iso(t + 17 * 3600000) })
      }
    }
    await bulk('practice_entries', entries2, 'practice_id,student_id,on_date', 'practice_entries')
    // самый слабый по пропускам — не зачтено (есть что показать)
    const weak = [...a2].sort((x, y) => y.miss - x.miss)[0]
    const { error: e3 } = await sb.from('practice_results').insert(a2.map((s) => ({
      practice_id: p2.id, student_id: s.id, passed: s !== weak,
      comment: s === weak ? 'Дневник заполнен не полностью, мини-проект не сдан. Пересдача — по согласованию с руководителем.' : null,
      set_by: teacherIds[1], set_at: iso(p2End + 2 * DAY),
    })))
    if (e3) die('practice_results', e3)
    log(`практика: 2 (идёт и завершена), записей дневника: ${entries.length + entries2.length}`)
  }

  // --- вопросы по оценкам: ответ дан, ждут ответа (вопрос родителя и апелляция), закрытый ---
  const { count: apCount } = await sb.from('grade_appeals').select('id', { count: 'exact', head: true })
  if (!apCount) {
    const parentId = await byEmail('parent@demo.kz')
    const gradesOf = async (sid, subj) => (await sb.from('grades').select('id, teacher_id, subject_id, value, lesson_date')
      .eq('student_id', sid).eq('subject_id', subjectId[subj]).order('value').limit(2)).data || []
    const [s1, s2, s3] = students
    const math = await gradesOf(s1.id, 'Математика')
    const inf = await gradesOf(s2.id, 'Информатика')
    const db = await gradesOf(s3.id, 'Базы данных')
    const H = 3600000
    const row = (g, x) => g && ({
      student_id: x.student, author_id: x.author ?? x.student, grade_id: g.id, teacher_id: g.teacher_id, subject_id: g.subject_id,
      grade_value: g.value, grade_date: g.lesson_date, kind: x.kind, message: x.message, status: x.status ?? 'open',
      reply: x.reply ?? null, replied_by: x.reply ? g.teacher_id : null, replied_at: x.reply ? iso(Date.now() - x.repliedAgo * H) : null,
      created_at: iso(Date.now() - x.ago * H), updated_at: iso(Date.now() - (x.repliedAgo ?? x.ago) * H),
    })
    const rows = [
      row(math[0], { student: s1.id, kind: 'question', ago: 72, repliedAgo: 50, status: 'answered',
        message: 'Здравствуйте! Подскажите, пожалуйста, какие ошибки были в работе? Хочу исправить оценку.',
        reply: 'Ошибки в задачах 3 и 4 — перепутаны формулы. Приходите на консультацию в четверг после 6-го урока, разберём и дам задание на исправление.' }),
      parentId && row(math[1], { student: s1.id, author: parentId, kind: 'question', ago: 5,
        message: 'Здравствуйте! Почему у дочери снизились оценки по математике и как ей лучше подготовиться к рубежному контролю?' }),
      row(inf[0], { student: s2.id, kind: 'appeal', ago: 26,
        message: 'Считаю, что оценка занижена: лабораторную сдал полностью, все задания работают. Прошу пересмотреть.' }),
      row(db[0], { student: s3.id, kind: 'question', ago: 240, repliedAgo: 230, status: 'closed',
        message: 'Можно ли пересдать эту работу?', reply: 'Да, на следующем уроке в конце занятия. Подготовьте нормализацию таблиц.' }),
    ].filter(Boolean)
    if (rows.length) {
      const { error } = await sb.from('grade_appeals').insert(rows)
      if (error) die('grade_appeals', error)
    }
    log(`вопросы по оценкам: ${rows.length}`)
  }
}

// 12в. Уборка: заявки от студентов (часть уже выполнена), закупка, отметки «убрано»
{
  const { count } = await sb.from('cleaning_reports').select('id', { count: 'exact', head: true })
  if (!count) {
    const janitorId = await byEmail('janitor@demo.kz')
    const H = 3600000
    const rows = [
      { type: 'request', item: 'paper', place: 'Туалет 2 этажа', created_by: students[0].id, ago: 0.4 },
      { type: 'request', item: 'spill', place: 'Коридор у каб. 205', note: 'Разлили чай у окна', created_by: students[5].id, ago: 1.1 },
      { type: 'request', item: 'soap', place: 'Туалет 3 этажа', created_by: teacherIds[2], ago: 2.5 },
      { type: 'request', item: 'trash', place: 'Актовый зал', created_by: students[9].id, ago: 26, done: true },
      { type: 'supply', item: 'paper', note: '20 рулонов, на складе осталось 3', created_by: janitorId, ago: 5 },
      { type: 'cleaned', item: 'cleaning', place: 'Столовая', created_by: janitorId, ago: 3 },
      { type: 'cleaned', item: 'cleaning', place: 'Спортзал', created_by: janitorId, ago: 22 },
    ].filter((r) => r.created_by)
    for (const { ago, done: isDone, ...r } of rows) {
      const at = iso(Date.now() - ago * H)
      const { data, error } = await sb.from('cleaning_reports').insert({ ...r, created_at: at }).select('id').single()
      if (error) die('cleaning_reports (примените миграцию 20261117000001)', error)
      if (isDone) await sb.from('cleaning_reports').update({ status: 'done', done_by: janitorId, done_at: iso(Date.now() - (ago - 1) * H) }).eq('id', data.id)
    }
    log(`уборка: ${rows.length} записей`)
  }
}

// 13. Постоянная 2FA для демо-аккаунтов с обязательным вторым фактором (ТОЛЬКО локальная база).
//     Один и тот же секрет у всех: добавьте его один раз в Google Authenticator — коды подходят и после supabase db reset.
//     Секрет пишем прямо в auth.mfa_factors через psql внутри контейнера базы (API так не умеет).
const DEMO_TOTP = 'NARXOZDEMOPORTALSECRETKEYABCDEFG'
{
  const MFA_ROLES = ['admin', 'director', 'deputy', 'educator', 'registrar', 'nurse', 'psychologist', 'social_ped']
  const emails = OTHERS.filter((o) => MFA_ROLES.includes(o.role)).map((o) => o.email)
  try {
    const pid = (readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8').match(/^project_id\s*=\s*"([^"]+)"/m) || [])[1] || 'narxoz-portal'
    const sql = `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
      select gen_random_uuid(), u.id, 'Narxoz demo', 'totp', 'verified', '${DEMO_TOTP}', now(), now()
      from auth.users u
      where u.email in (${emails.map((e) => `'${e}'`).join(', ')})
        and not exists (select 1 from auth.mfa_factors f where f.user_id = u.id);`
    execFileSync('docker', ['exec', '-i', `supabase_db_${pid}`, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql, stdio: ['pipe', 'pipe', 'pipe'] })
    log(`2FA демо: постоянный ключ для ${emails.length} аккаунтов`)
  } catch (e) {
    console.warn('⚠️  Постоянную 2FA для демо-аккаунтов настроить не удалось (нужен запущенный Docker):', String(e.message || e).split('\n')[0])
  }
}

// уведомления: триггеры создали тысячи (по одному на каждую оценку) — убираем их и оставляем несколько живых для показа
await sb.from('notifications').delete().gte('created_at', SEED_START)
{
  const parentId = await byEmail('parent@demo.kz')
  const s1 = students[0]
  const DEMO_N = [
    { user_id: s1.id, title: 'Новая оценка', message: 'Информатика: 91', link: '/grades', ago: 2 },
    { user_id: s1.id, title: 'Домашнее задание проверено', message: 'Базы данных: 88 — «Отлично! Всё верно.»', link: '/homework', ago: 20 },
    parentId && { user_id: parentId, title: 'Новая оценка у ребёнка', message: 'Математика: 64', link: '/child', ago: 50 },
    parentId && { user_id: parentId, title: 'Новое сообщение', message: 'Сауле Нурпеисова ответила вам', link: '/messages', ago: 24 * 60 },
    { user_id: teacherIds[0], title: 'Сданы работы', message: '5 новых работ ждут проверки', link: '/homework', ago: 35 },
    { user_id: teacherIds[0], title: 'Вопрос по оценке', message: `${students[0].name}: Математика`, link: '/grades/appeals', ago: 5 * 60 },
    nurseId && { user_id: nurseId, title: 'Новая справка на проверку', message: 'Две справки ждут проверки', link: '/nurse/certs', ago: 15 },
  ].filter(Boolean)
  await sb.from('notifications').insert(DEMO_N.map(({ ago, ...x }) => ({ ...x, created_at: iso(Date.now() - ago * 60000) })))
}
// очередь Telegram: если к демо-аккаунту привязан бот — не рассылаем ему тысячи «оценок»
await sb.from('telegram_outbox').delete().gte('created_at', SEED_START)

void adminDemoId


console.log(`Готово. Групп: ${GROUPS.length}, студентов: ${students.length}, преподавателей: ${TEACHERS.length}, родителей: ${parents.length + 1}.`)
console.log(`Оценок: ${grd.length}, отметок посещаемости: ${att.length} (с 1 сентября по вчера, по расписанию).`)
console.log(`Пароль у всех: ${PASSWORD}`)
console.log('Сотрудники: admin, director, deputy, educator, registrar, canteen, smm, nurse, psychologist, social, tech, janitor, guard, library @demo.kz')
console.log(`Преподаватели: teacher1…teacher${TEACHERS.length}@demo.kz (teacher1–4 — кураторы ${GROUPS.map((g) => GROUP_NAME[g]).join(', ')})`)
console.log(`Студенты: student1…student${n}@demo.kz (первый в каждой группе — староста)`)
console.log(`Родители: parent@demo.kz (ребёнок — student1), parent2…parent${parents.length + 1}@demo.kz`)
console.log('Коды приглашения: DEMO-STUDENT-A1, DEMO-TEACHER')
console.log(`2FA демо-аккаунтов (admin, director, deputy, educator, registrar, nurse, psychologist, social): ключ ${DEMO_TOTP} — см. ACCESS.local.md`)
