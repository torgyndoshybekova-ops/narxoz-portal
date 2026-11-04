// Telegram-бот портала Narxoz: уведомления вместо пуш-уведомлений и короткие команды.
//
// Запуск:   npm run bot              (облако, переменные из .env.local)
//           npm run bot:lan          (локальная сеть, переменные из .env.lan)
// Нужно в .env.local / .env.lan:
//   TELEGRAM_BOT_TOKEN=…                токен от @BotFather (никому не пересылайте)
//   NEXT_PUBLIC_TELEGRAM_BOT=имя_бота   без @, для кнопки «Подключить» в профиле
//   PORTAL_URL=https://…                адрес портала для кнопок «Открыть в портале» (необязательно)
//
// Бот работает сам, без вебхука: забирает сообщения у Telegram (long polling) и раз в 2 секунды
// отправляет новые уведомления из очереди telegram_outbox (её заполняет база, миграция 20261104000001).
import { createClient } from '@supabase/supabase-js'

const TOKEN = process.env.TELEGRAM_BOT_TOKEN
const API = (process.env.TELEGRAM_API || 'https://api.telegram.org') + '/bot' + TOKEN
const PORTAL = (process.env.PORTAL_URL || '').replace(/\/$/, '')
const POLL_TIMEOUT = Number(process.env.TELEGRAM_POLL_TIMEOUT || 25)
if (!TOKEN) {
  console.error('Нет TELEGRAM_BOT_TOKEN. Создайте бота у @BotFather и добавьте токен в .env.local (или .env.lan).')
  process.exit(1)
}
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Нет NEXT_PUBLIC_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY.')
  process.exit(1)
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

// ---------- Telegram API ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function tg(method, body, timeoutMs = (POLL_TIMEOUT + 10) * 1000) {
  const ctrl = new AbortController()
  const tm = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${API}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
    return await res.json().catch(() => ({ ok: false, error_code: res.status, description: 'bad json' }))
  } catch (e) {
    return { ok: false, error_code: 0, description: String(e?.message || e) }
  } finally {
    clearTimeout(tm)
  }
}
// токен мероприятия из чата ([[event:uuid]]) в уведомлении не показываем — остаётся «📅 Мероприятие»
const clean = (s) => String(s ?? '').replace(/\s*\[\[event:[0-9a-f-]{36}\]\]/gi, '').trim()
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// кнопка-ссылка на портал: Telegram принимает только настоящие http(s)-адреса
const portalButton = (link) =>
  PORTAL && /^https?:\/\//.test(PORTAL) && typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
    ? { inline_keyboard: [[{ text: 'Открыть в портале', url: PORTAL + link }]] }
    : undefined

async function send(chatId, text, extra = {}) {
  const base = { chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }
  if (!extra.reply_markup) delete extra.reply_markup
  let r = await tg('sendMessage', { ...base, ...extra })
  // адрес портала Telegram не принял (например, narxoz.local) — отправляем без кнопки
  if (!r.ok && r.error_code === 400 && extra.reply_markup && /url|button/i.test(r.description || '')) {
    const rest = { ...extra }
    delete rest.reply_markup
    r = await tg('sendMessage', { ...base, ...rest })
  }
  return r
}

// ---------- время по Алматы ----------
function almaty() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  )
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday]
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, wd }
}
const fmtDue = (iso) => new Date(iso).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const fmtDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
const DAYS = ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье']
const one = (v) => (Array.isArray(v) ? v[0] : v)

// ---------- кто пишет боту ----------
async function linkByChat(chatId) {
  const { data } = await db.from('telegram_links').select('*').eq('chat_id', chatId).maybeSingle()
  if (!data) return null
  const { data: p } = await db.from('profiles').select('id, full_name, role, group_id, child_id').eq('id', data.user_id).maybeSingle()
  if (!p) return null
  // у родителя данные — его ребёнка
  let subject = p
  if (p.role === 'parent' && p.child_id) {
    const { data: c } = await db.from('profiles').select('id, full_name, role, group_id').eq('id', p.child_id).maybeSingle()
    if (c) subject = c
  }
  return { link: data, me: p, subject }
}
// порядок «Имя Фамилия» / «Фамилия Имя» в профилях разный — обращаемся по полному имени
const firstName = (full) => (full || '').trim()

const HELP = (name) =>
  `${name ? `Здравствуйте, ${esc(name)}! ` : ''}Я бот портала <b>Narxoz</b>.\n\n` +
  'Сюда приходят уведомления портала: оценки, посещаемость, задания, сообщения, мероприятия, библиотека, столовая.\n\n' +
  '/today — расписание на сегодня\n/tomorrow — на завтра\n/grades — последние оценки\n/hw — домашние задания\n/events — мероприятия\n/settings — настройки уведомлений\n/stop — отключить бота'
const NOT_LINKED =
  'Этот чат ещё не подключён к порталу.\n\nОткройте портал → <b>Профиль</b> → <b>Telegram</b> → «Подключить». Бот откроется сам, и уведомления начнут приходить сюда.'

// ---------- сводки для администрации ----------
const LEADERS = ['admin', 'director', 'deputy', 'educator', 'registrar']
const ROLE_RU = { admin: 'администратор', director: 'директор', deputy: 'заместитель по учебной работе', educator: 'заместитель по воспитательной работе', registrar: 'регистратор', teacher: 'преподаватель', student: 'студент', parent: 'родитель' }
const isLeader = (ctx) => LEADERS.includes(ctx.me.role)
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

async function staffToday(ctx, dayShift = 0) {
  const a = almaty()
  const wd = ((a.wd - 1 + dayShift) % 7) + 1
  const from = new Date(Date.now() + dayShift * 86400000)
  const day = from.toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const [{ count: lessons }, { data: ev }] = await Promise.all([
    db.from('lessons').select('id', { count: 'exact', head: true }).eq('day_of_week', wd),
    db.from('events').select('title, starts_at, location, emoji').gte('starts_at', `${day}T00:00:00+05:00`).lt('starts_at', `${day}T23:59:59+05:00`).order('starts_at'),
  ])
  return (
    `<b>${dayShift ? 'Завтра' : 'Сегодня'}, ${DAYS[wd]}</b> · колледж\n` +
    `Пар по расписанию: <b>${lessons || 0}</b>\n` +
    (ev?.length ? '\nМероприятия:\n' + ev.map((e) => `• ${fmtDue(e.starts_at).slice(-5)} ${e.emoji || '🎉'} ${esc(e.title)}${e.location ? ` · ${esc(e.location)}` : ''}`).join('\n') : '\nМероприятий нет.')
  )
}

async function staffGrades() {
  const since = new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const [{ data: g }, { data: att }] = await Promise.all([
    db.from('grades').select('value').gte('lesson_date', since).limit(20000),
    db.from('attendance').select('status').gte('lesson_date', since).limit(20000),
  ])
  const vals = (g || []).map((x) => Number(x.value))
  const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  const low = vals.filter((v) => v < 50).length
  const present = (att || []).filter((x) => x.status !== 'absent').length
  return (
    '<b>Колледж за 7 дней</b>\n' +
    `Оценок поставлено: <b>${vals.length}</b>${avg !== null ? ` · средний балл <b>${avg}</b>` : ''}\n` +
    `Неудовлетворительных (ниже 50): <b>${low}</b>\n` +
    `Посещаемость: <b>${att?.length ? pct(present, att.length) + '%' : '—'}</b>${att?.length ? ` (${att.length - present} пропусков)` : ''}`
  )
}

async function staffHw() {
  const now = new Date()
  const week = new Date(now.getTime() + 7 * 86400000).toISOString()
  const [{ count: due }, { count: toCheck }] = await Promise.all([
    db.from('homework').select('id', { count: 'exact', head: true }).gt('due_at', now.toISOString()).lt('due_at', week),
    db.from('homework_submissions').select('id', { count: 'exact', head: true }).neq('status', 'graded'),
  ])
  return `<b>Домашние задания</b> · колледж\nСо сроком на этой неделе: <b>${due || 0}</b>\nСданных работ ждут проверки: <b>${toCheck || 0}</b>`
}

// ---------- команды ----------
async function cmdToday(ctx, dayShift = 0) {
  if (isLeader(ctx)) return staffToday(ctx, dayShift)
  const a = almaty()
  const wd = ((a.wd - 1 + dayShift) % 7) + 1
  const s = ctx.subject
  let q = db
    .from('lessons')
    .select('start_time, end_time, room, teacher_subjects!inner(group_id, teacher_id, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name))')
    .eq('day_of_week', wd)
    .order('start_time')
  if (ctx.me.role === 'teacher') q = q.eq('teacher_subjects.teacher_id', ctx.me.id)
  else if (s.group_id) q = q.eq('teacher_subjects.group_id', s.group_id)
  else return 'Расписание есть у студентов, родителей и преподавателей.'
  const { data, error } = await q
  if (error) return 'Не удалось получить расписание, попробуйте позже.'
  const head = `<b>${dayShift ? 'Завтра' : 'Сегодня'}, ${DAYS[wd]}</b>${ctx.me.role === 'parent' ? ` · ${esc(s.full_name)}` : ''}`
  if (!data?.length) return `${head}\nПар нет 🎉`
  return (
    head +
    '\n' +
    data
      .map((l) => {
        const ts = one(l.teacher_subjects)
        const who = ctx.me.role === 'teacher' ? one(ts?.groups)?.name : one(ts?.profiles)?.full_name
        return `• ${l.start_time.slice(0, 5)}–${l.end_time.slice(0, 5)} <b>${esc(one(ts?.subjects)?.name || '—')}</b>${l.room ? `, ауд. ${esc(l.room)}` : ''}${who ? `\n   ${esc(who)}` : ''}`
      })
      .join('\n')
  )
}

async function cmdToGrade(ctx) {
  const { data: hw } = await db.from('homework').select('id').eq('teacher_id', ctx.me.id)
  const ids = (hw || []).map((h) => h.id)
  if (!ids.length) return 'Работ на проверку нет.'
  const { count } = await db.from('homework_submissions').select('id', { count: 'exact', head: true }).in('homework_id', ids).neq('status', 'graded')
  return `Работ ждут проверки: <b>${count || 0}</b>`
}

async function cmdGrades(ctx) {
  if (isLeader(ctx)) return staffGrades()
  if (ctx.me.role === 'teacher') return cmdToGrade(ctx)
  if (ctx.subject.role !== 'student') return 'Оценки есть у студентов и их родителей.'
  const { data } = await db.from('grades').select('value, lesson_date, subjects(name)').eq('student_id', ctx.subject.id).order('lesson_date', { ascending: false }).limit(200)
  if (!data?.length) return 'Оценок пока нет.'
  const avg = Math.round(data.reduce((a, g) => a + Number(g.value), 0) / data.length)
  const mark = (v) => (v >= 90 ? '🟢' : v >= 75 ? '🟡' : v >= 50 ? '🟠' : '🔴')
  return (
    `<b>Последние оценки</b>${ctx.me.role === 'parent' ? ` · ${esc(ctx.subject.full_name)}` : ''}\n` +
    data
      .slice(0, 10)
      .map((g) => `${mark(Number(g.value))} ${fmtDay(g.lesson_date)} · ${esc(one(g.subjects)?.name || '—')}: <b>${g.value}</b>`)
      .join('\n') +
    `\n\nСредний балл: <b>${avg}</b> (по ${data.length} оценкам)`
  )
}

async function cmdHw(ctx) {
  if (isLeader(ctx)) return staffHw()
  if (ctx.me.role === 'teacher') return cmdToGrade(ctx)
  const s = ctx.subject
  if (s.role !== 'student' || !s.group_id) return 'Задания есть у студентов и их родителей.'
  const since = new Date(Date.now() - 3 * 86400000).toISOString()
  const { data: hw } = await db.from('homework').select('id, title, due_at, subjects(name)').eq('group_id', s.group_id).gte('due_at', since).order('due_at').limit(20)
  if (!hw?.length) return 'Заданий нет.'
  const { data: subs } = await db.from('homework_submissions').select('homework_id, status, grade').eq('student_id', s.id).in('homework_id', hw.map((h) => h.id))
  const by = new Map((subs || []).map((x) => [x.homework_id, x]))
  const now = Date.now()
  return (
    `<b>Домашние задания</b>${ctx.me.role === 'parent' ? ` · ${esc(s.full_name)}` : ''}\n` +
    hw
      .map((h) => {
        const sub = by.get(h.id)
        const st = sub?.status === 'graded' ? `✅ ${sub.grade ?? ''}` : sub ? '📤 сдано' : Date.parse(h.due_at) < now ? '❗ не сдано, срок прошёл' : '⏳ не сдано'
        return `• <b>${esc(one(h.subjects)?.name || '—')}</b>: ${esc(h.title)}\n   до ${fmtDue(h.due_at)} — ${st}`
      })
      .join('\n')
  )
}

async function cmdEvents(ctx) {
  const { data: ev } = await db.from('events').select('id, title, starts_at, location, emoji').gt('starts_at', new Date().toISOString()).order('starts_at').limit(5)
  if (!ev?.length) return { text: 'Ближайших мероприятий нет.' }
  const { data: going } = await db.from('event_going').select('event_id, waitlist').eq('user_id', ctx.me.id).in('event_id', ev.map((e) => e.id))
  const g = new Map((going || []).map((x) => [x.event_id, x]))
  const text =
    '<b>Ближайшие мероприятия</b>\n' +
    ev
      .map((e, i) => {
        const st = g.has(e.id) ? (g.get(e.id).waitlist ? '\n   ⏳ вы в очереди' : '\n   ✅ вы записаны') : ''
        return `${i + 1}. ${e.emoji || '🎉'} <b>${esc(e.title)}</b>\n   ${fmtDue(e.starts_at)}${e.location ? ` · ${esc(e.location)}` : ''}${st}`
      })
      .join('\n')
  const rows = ev.map((e, i) => [g.has(e.id) ? { text: `${i + 1}. Отменить запись`, callback_data: `ev-:${e.id}` } : { text: `${i + 1}. Пойду`, callback_data: `ev+:${e.id}` }])
  return { text, reply_markup: { inline_keyboard: rows } }
}

const CATS = [
  ['study', '📚 Учёба'],
  ['homework', '📝 Задания'],
  ['messages', '💬 Сообщения'],
  ['events', '🎉 Мероприятия'],
  ['services', '🏪 Библиотека и столовая'],
  ['other', '🔔 Прочее'],
]
function settingsView(l) {
  const on = (b) => (b ? '✅' : '⬜️')
  const quiet = !!(l.quiet_from && l.quiet_to)
  return {
    text:
      '<b>Настройки уведомлений</b>\n\n' +
      `Уведомления: ${l.detailed ? 'подробные (оценка, предмет, текст сообщения)' : 'короткие — без баллов и имён'}\n` +
      `Тихие часы: ${quiet ? `${l.quiet_from.slice(0, 5)}–${l.quiet_to.slice(0, 5)}, сообщения придут после` : 'выключены'}\n\nНажмите, чтобы переключить:`,
    reply_markup: {
      inline_keyboard: [
        [{ text: `${on(l.detailed)} Подробные уведомления`, callback_data: 'set:detailed' }],
        [{ text: `${on(quiet)} Тихие часы 22:00–07:00`, callback_data: 'set:quiet' }],
        [
          { text: `${on(l.morning)} Утром расписание`, callback_data: 'set:morning' },
          { text: `${on(l.reminders)} Напоминать о сроках`, callback_data: 'set:reminders' },
        ],
        ...CATS.map(([k, label]) => [{ text: `${on(!l.muted.includes(k))} ${label}`, callback_data: `mute:${k}` }]),
      ],
    },
  }
}

async function onMessage(m) {
  if (m.chat?.type !== 'private') return // только личные чаты: в группе данные увидели бы чужие
  const chatId = m.chat.id
  const text = (m.text || '').trim()
  const [cmd0, arg] = text.split(/\s+/, 2)
  const cmd = (cmd0 || '').replace(/@.*$/, '').toLowerCase()

  if (cmd === '/start' && arg) {
    if (!/^[0-9a-f]{32}$/.test(arg)) return send(chatId, 'Ссылка устарела. Откройте «Подключить Telegram» в профиле ещё раз.')
    const { data, error } = await db.rpc('telegram_link_finish', { p_code: arg, p_chat: chatId, p_username: m.from?.username || null })
    if (error) return send(chatId, 'Не получилось подключить, попробуйте позже.')
    if (!data) return send(chatId, 'Ссылка устарела (действует 10 минут). Откройте «Подключить Telegram» в профиле ещё раз.')
    const who = `${data.name ? esc(data.name) : 'аккаунт'}${ROLE_RU[data.role] ? ` (${ROLE_RU[data.role]})` : ''}`
    return send(chatId, `✅ Готово! Telegram подключён к порталу: ${who}.\n\n${HELP(firstName(data.name))}`)
  }

  const ctx = await linkByChat(chatId)
  if (!ctx) return send(chatId, NOT_LINKED)
  switch (cmd) {
    case '/start':
    case '/help':
      return send(chatId, HELP(firstName(ctx.me.full_name)))
    case '/today':
      return send(chatId, await cmdToday(ctx))
    case '/tomorrow':
      return send(chatId, await cmdToday(ctx, 1))
    case '/grades':
      return send(chatId, await cmdGrades(ctx), { reply_markup: portalButton('/grades') })
    case '/hw':
      return send(chatId, await cmdHw(ctx), { reply_markup: portalButton('/homework') })
    case '/events': {
      const r = await cmdEvents(ctx)
      return send(chatId, r.text, { reply_markup: r.reply_markup })
    }
    case '/settings': {
      const v = settingsView(ctx.link)
      return send(chatId, v.text, { reply_markup: v.reply_markup })
    }
    case '/stop':
      await db.from('telegram_links').delete().eq('chat_id', chatId)
      return send(chatId, 'Бот отключён, уведомления больше не придут. Подключить снова можно в профиле портала.')
    default:
      return send(chatId, 'Не понял команду.\n\n' + HELP(''))
  }
}

async function onCallback(q) {
  const chatId = q.message?.chat?.id
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text })
  const ctx = chatId ? await linkByChat(chatId) : null
  if (!ctx) return answer('Чат не подключён к порталу')
  const [kind, val] = String(q.data || '').split(':')

  if (kind === 'set' || kind === 'mute') {
    const l = ctx.link
    let patch = null
    if (kind === 'mute' && CATS.some(([k]) => k === val)) patch = { muted: l.muted.includes(val) ? l.muted.filter((x) => x !== val) : [...l.muted, val] }
    else if (kind === 'set' && val === 'quiet') patch = l.quiet_from && l.quiet_to ? { quiet_from: null, quiet_to: null } : { quiet_from: '22:00', quiet_to: '07:00' }
    else if (kind === 'set' && ['detailed', 'morning', 'reminders'].includes(val)) patch = { [val]: !l[val] }
    if (!patch) return answer('')
    const { data } = await db.from('telegram_links').update(patch).eq('user_id', l.user_id).select('*').single()
    if (data) {
      const v = settingsView(data)
      await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: v.text, parse_mode: 'HTML', reply_markup: v.reply_markup })
    }
    return answer('Сохранено')
  }

  if (kind === 'ev+' || kind === 'ev-') {
    if (!/^[0-9a-f-]{36}$/.test(val || '')) return answer('')
    const { data: e } = await db.from('events').select('id, starts_at').eq('id', val).maybeSingle()
    if (!e || Date.parse(e.starts_at) <= Date.now()) return answer('Мероприятие уже началось')
    if (kind === 'ev+') {
      const { error } = await db.from('event_going').insert({ event_id: e.id, user_id: ctx.me.id })
      if (error && !/duplicate|unique/i.test(error.message)) return answer('Не получилось: ' + error.message.slice(0, 120))
    } else {
      await db.from('event_going').delete().eq('event_id', e.id).eq('user_id', ctx.me.id)
    }
    const r = await cmdEvents(ctx)
    await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: r.text, parse_mode: 'HTML', reply_markup: r.reply_markup })
    return answer(kind === 'ev+' ? 'Записал' : 'Запись отменена')
  }
  return answer('')
}

// ---------- 1. сообщения от людей (long polling) ----------
let offset = 0
async function pollLoop() {
  for (;;) {
    const r = await tg('getUpdates', { offset, timeout: POLL_TIMEOUT, allowed_updates: ['message', 'callback_query'] })
    if (!r.ok) {
      if (r.error_code === 401) {
        console.error('Telegram отклонил токен (401). Проверьте TELEGRAM_BOT_TOKEN.')
        process.exit(1)
      }
      if (r.error_code === 409) console.error('Бот уже запущен где-то ещё (409): оставьте один процесс.')
      await sleep(3000)
      continue
    }
    for (const u of r.result) {
      offset = u.update_id + 1
      try {
        if (u.message) await onMessage(u.message)
        else if (u.callback_query) await onCallback(u.callback_query)
      } catch (e) {
        console.error('[update]', e?.message || e)
      }
    }
  }
}

// ---------- 2. уведомления портала → Telegram ----------
const SHORT = {
  study: '📚 Новое по учёбе: оценка или посещаемость',
  homework: '📝 Новое по домашним заданиям',
  messages: '💬 Новое сообщение',
  events: '🎉 Новое о мероприятиях',
  services: '🏪 Новое: библиотека или столовая',
  other: '🔔 Новое уведомление',
}
async function outboxLoop() {
  for (;;) {
    try {
      const { data, error } = await db.rpc('telegram_claim', { p_limit: 20 })
      if (error) console.error('[outbox]', error.message)
      for (const n of data || []) {
        // короткий режим: ни баллов, ни имён — только раздел; подробности в портале
        const text = n.detailed ? `🔔 <b>${esc(n.title)}</b>${n.message ? '\n' + esc(clean(n.message)) : ''}` : `${SHORT[n.category] || SHORT.other}\nПодробности — в портале.`
        const r = await send(n.chat_id, text, { reply_markup: portalButton(n.link) })
        if (r.ok) await db.from('telegram_outbox').update({ sent_at: new Date().toISOString(), error: null }).eq('id', n.id)
        else {
          await db.from('telegram_outbox').update({ error: String(r.description || r.error_code).slice(0, 200) }).eq('id', n.id)
          // человек заблокировал бота — выключаем, чтобы не стучаться зря
          if (r.error_code === 403) await db.from('telegram_links').update({ enabled: false }).eq('chat_id', n.chat_id)
          if (r.error_code === 429) await sleep(((r.parameters?.retry_after || 3) + 1) * 1000)
        }
        await sleep(40) // не больше ~25 сообщений в секунду
      }
      if (!data?.length) await sleep(2000)
    } catch (e) {
      console.error('[outbox]', e?.message || e)
      await sleep(5000)
    }
  }
}

// ---------- 3. по расписанию: утреннее расписание и напоминания о сроках ----------
async function once(userId, kind, ref) {
  const { error } = await db.from('telegram_sent_once').insert({ user_id: userId, kind, ref })
  return !error // ошибка уникальности — уже отправляли
}
async function scheduleTick() {
  const a = almaty()
  const { data: links } = await db.from('telegram_links').select('chat_id, user_id, morning, reminders').eq('enabled', true)
  for (const l of links || []) {
    if (!l.morning && !l.reminders) continue
    const ctx = await linkByChat(l.chat_id)
    if (!ctx) continue
    // утром с 07:30 до 09:00 — расписание на день (если пары есть)
    if (l.morning && a.wd <= 6 && a.hm >= '07:30' && a.hm < '09:00' && ['student', 'parent', 'teacher', ...LEADERS].includes(ctx.me.role)) {
      const text = await cmdToday(ctx)
      if (!/Пар нет|Расписание есть|Не удалось/.test(text) && (await once(l.user_id, 'morning', a.date))) await send(l.chat_id, '☀️ Доброе утро!\n\n' + text)
    }
    // с 09:00 до 21:00 — несданные задания со сроком в ближайшие 24 часа
    if (l.reminders && a.hm >= '09:00' && a.hm < '21:00' && ctx.subject.role === 'student' && ctx.subject.group_id) {
      const now = new Date()
      const { data: hw } = await db
        .from('homework')
        .select('id, title, due_at, subjects(name)')
        .eq('group_id', ctx.subject.group_id)
        .gt('due_at', now.toISOString())
        .lt('due_at', new Date(now.getTime() + 86400000).toISOString())
      if (!hw?.length) continue
      const { data: subs } = await db.from('homework_submissions').select('homework_id').eq('student_id', ctx.subject.id).in('homework_id', hw.map((h) => h.id))
      const done = new Set((subs || []).map((s) => s.homework_id))
      for (const h of hw) {
        if (done.has(h.id) || !(await once(l.user_id, 'due', h.id))) continue
        const who = ctx.me.role === 'parent' ? ` (${esc(ctx.subject.full_name)})` : ''
        await send(l.chat_id, `⏰ Скоро срок${who}: <b>${esc(one(h.subjects)?.name || '—')}</b> — ${esc(h.title)}\nдо ${fmtDue(h.due_at)}, работа ещё не сдана.`, {
          reply_markup: portalButton(`/homework/${h.id}`),
        })
      }
    }
  }
}
async function scheduleLoop() {
  let lastClean = ''
  for (;;) {
    try {
      await scheduleTick()
      // «Скоро начнётся» за час — всем записавшимся (уведомление уйдёт и в портал, и сюда)
      const { error: remErr } = await db.rpc('event_reminders_all')
      if (remErr && !/Could not find|does not exist|PGRST202/.test(remErr.message)) console.error('[reminders]', remErr.message)
      const d = almaty().date
      if (d !== lastClean) {
        lastClean = d
        await db.rpc('telegram_cleanup')
      }
    } catch (e) {
      console.error('[schedule]', e?.message || e)
    }
    await sleep(Number(process.env.TELEGRAM_SCHEDULE_MS || 60000))
  }
}

// ---------- старт ----------
const me = await tg('getMe', {})
if (!me.ok) {
  console.error('Не удалось связаться с Telegram:', me.description)
  process.exit(1)
}
await tg('deleteWebhook', {}) // если раньше стоял вебхук, getUpdates не работал бы
await tg('setMyCommands', {
  commands: [
    { command: 'today', description: 'Расписание на сегодня' },
    { command: 'tomorrow', description: 'Расписание на завтра' },
    { command: 'grades', description: 'Последние оценки' },
    { command: 'hw', description: 'Домашние задания' },
    { command: 'events', description: 'Мероприятия' },
    { command: 'settings', description: 'Настройки уведомлений' },
    { command: 'stop', description: 'Отключить бота' },
  ],
})
// описание бота: «Что умеет этот бот?» на первом экране и строка в профиле бота
await tg('setMyDescription', {
  description:
    'Официальный бот портала Narxoz College.\n\nУведомления портала в Telegram: оценки, посещаемость, домашние задания, сообщения, мероприятия, библиотека и столовая. Расписание на день и напоминания о сроках.\n\nЧтобы подключиться: портал → Профиль → Telegram → «Подключить».',
})
await tg('setMyShortDescription', { short_description: 'Уведомления портала Narxoz College: оценки, задания, сообщения, мероприятия.' })
console.log(`Бот @${me.result.username} запущен. Остановить: Ctrl+C`)
void Promise.all([pollLoop(), outboxLoop(), scheduleLoop()])
