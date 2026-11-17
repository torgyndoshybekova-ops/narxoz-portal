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
//
// Это же — воркер уведомлений портала:
//   • раз в минуту зовёт deadline_reminders_all() — сроки ДЗ, этапов курсовой, возврата книг (миграция 20261114000001);
//   • рассылает Web Push из очереди push_outbox, если заданы ключи VAPID:
//       NEXT_PUBLIC_VAPID_PUBLIC_KEY=…   VAPID_PRIVATE_KEY=…   VAPID_SUBJECT=mailto:…
//     (ключи: npx web-push generate-vapid-keys). Без токена Telegram воркер работает только для Web Push.
// Язык — у каждого чата свой (telegram_links.lang: ru | kk | en), тексты в scripts/bot-i18n.mjs.
import { createClient } from '@supabase/supabase-js'
import { tr, LANGS, LANG_NAMES, LOCALE, DAYS, COMMANDS, ABOUT, fromTgLang } from './bot-i18n.mjs'
import { trNotifTitle, trNotifMessage } from '../src/lib/i18n/notifText.mjs'

const TOKEN = process.env.TELEGRAM_BOT_TOKEN
const API = (process.env.TELEGRAM_API || 'https://api.telegram.org') + '/bot' + TOKEN
const PORTAL = (process.env.PORTAL_URL || '').replace(/\/$/, '')
const POLL_TIMEOUT = Number(process.env.TELEGRAM_POLL_TIMEOUT || 25)
const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || ''
let webpush = null
if (VAPID_PUBLIC && VAPID_PRIVATE) {
  try {
    webpush = (await import('web-push')).default
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@narxoz.local', VAPID_PUBLIC, VAPID_PRIVATE)
  } catch (e) {
    console.error('Web Push выключен: не удалось подключить web-push —', e?.message || e)
    webpush = null
  }
}
if (!TOKEN && !webpush) {
  console.error('Нет TELEGRAM_BOT_TOKEN и ключей VAPID. Добавьте токен бота от @BotFather и/или ключи Web Push в .env.local (или .env.lan).')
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
const portalButton = (link, lang = 'ru') =>
  PORTAL && /^https?:\/\//.test(PORTAL) && typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
    ? { inline_keyboard: [[{ text: tr(lang, 'open_portal'), url: PORTAL + link }]] }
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

// чётность учебной недели — как в базе (public.week_parity): неделя с 1 сентября — 1-я, нечётная
function weekParity(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number)
  const sept1 = Date.UTC(m >= 9 ? y : y - 1, 8, 1)
  const monday = sept1 - ((new Date(sept1).getUTCDay() + 6) % 7) * 86400000
  return Math.floor((Date.UTC(y, m - 1, d) - monday) / 86400000 / 7) % 2 === 0 ? 'odd' : 'even'
}
const dayISO = (shift) => new Date(Date.now() + shift * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
const fmtDue = (iso, lang = 'ru') => new Date(iso).toLocaleString(LOCALE[lang] || 'ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const fmtHm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const fmtDay = (d, lang = 'ru') => new Date(d + 'T12:00:00Z').toLocaleDateString(LOCALE[lang] || 'ru-RU', { day: 'numeric', month: 'short' })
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
  return { link: data, me: p, subject, lang: LANGS.includes(data.lang) ? data.lang : 'ru' }
}
// порядок «Имя Фамилия» / «Фамилия Имя» в профилях разный — обращаемся по полному имени
const firstName = (full) => (full || '').trim()

const HELP = (lang, name) => (name ? tr(lang, 'hello', { name: esc(name) }) : '') + tr(lang, 'help')
const NOT_LINKED = (lang) => tr(lang, 'not_linked')

// ---------- сводки для администрации ----------
const LEADERS = ['admin', 'director', 'deputy', 'educator', 'registrar']
const roleName = (lang, role) => { const v = tr(lang, `role_${role}`); return v === `role_${role}` ? '' : v }
const isLeader = (ctx) => LEADERS.includes(ctx.me.role)
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

async function staffToday(ctx, dayShift = 0) {
  const a = almaty()
  const wd = ((a.wd - 1 + dayShift) % 7) + 1
  const from = new Date(Date.now() + dayShift * 86400000)
  const day = from.toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
  const [{ count: lessons }, { data: ev }] = await Promise.all([
    db.from('lessons').select('id', { count: 'exact', head: true }).eq('day_of_week', wd).in('week_type', ['every', weekParity(day)]),
    db.from('events').select('title, starts_at, location, emoji').gte('starts_at', `${day}T00:00:00+05:00`).lt('starts_at', `${day}T23:59:59+05:00`).order('starts_at'),
  ])
  const L = ctx.lang
  return (
    `<b>${tr(L, dayShift ? 'tomorrow' : 'today')}, ${DAYS[L][wd]}</b> · ${tr(L, 'college')}\n` +
    tr(L, 'lessons_count', { n: lessons || 0 }) + '\n' +
    (ev?.length ? `\n${tr(L, 'events_head')}\n` + ev.map((e) => `• ${fmtHm(e.starts_at)} ${esc(e.emoji || '🎉')} ${esc(e.title)}${e.location ? ` · ${esc(e.location)}` : ''}`).join('\n') : `\n${tr(L, 'no_events_day')}`)
  )
}

async function staffGrades(L) {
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
    tr(L, 'week_head') + '\n' +
    tr(L, 'grades_given', { n: vals.length }) + (avg !== null ? tr(L, 'avg_part', { n: avg }) : '') + '\n' +
    tr(L, 'low', { n: low }) + '\n' +
    tr(L, 'attendance', { v: att?.length ? pct(present, att.length) + '%' : '—' }) + (att?.length ? tr(L, 'absences', { n: att.length - present }) : '')
  )
}

async function staffHw(L) {
  const now = new Date()
  const week = new Date(now.getTime() + 7 * 86400000).toISOString()
  const [{ count: due }, { count: toCheck }] = await Promise.all([
    db.from('homework').select('id', { count: 'exact', head: true }).gt('due_at', now.toISOString()).lt('due_at', week),
    db.from('homework_submissions').select('id', { count: 'exact', head: true }).neq('status', 'graded'),
  ])
  return `${tr(L, 'hw_head_college')}\n${tr(L, 'hw_due_week', { n: due || 0 })}\n${tr(L, 'hw_to_check', { n: toCheck || 0 })}`
}

// ---------- команды ----------
async function cmdToday(ctx, dayShift = 0) {
  if (isLeader(ctx)) return staffToday(ctx, dayShift)
  const L = ctx.lang
  const a = almaty()
  const wd = ((a.wd - 1 + dayShift) % 7) + 1
  const s = ctx.subject
  let q = db
    .from('lessons')
    .select('start_time, end_time, room, teacher_subjects!inner(group_id, teacher_id, subjects(name), groups(name), profiles!teacher_subjects_teacher_id_fkey(full_name))')
    .eq('day_of_week', wd)
    .in('week_type', ['every', weekParity(dayISO(dayShift))]) // уроки «через неделю» — только в свою неделю
    .order('start_time')
  if (ctx.me.role === 'teacher') q = q.eq('teacher_subjects.teacher_id', ctx.me.id)
  else if (s.group_id) q = q.eq('teacher_subjects.group_id', s.group_id)
  else {
    ctx.noLessons = true // утром такое не отправляем
    return tr(L, 'sched_only')
  }
  const { data, error } = await q
  if (error) {
    ctx.noLessons = true
    return tr(L, 'sched_err')
  }
  const head = `<b>${tr(L, dayShift ? 'tomorrow' : 'today')}, ${DAYS[L][wd]}</b>${ctx.me.role === 'parent' ? ` · ${esc(s.full_name)}` : ''}`
  if (!data?.length) {
    ctx.noLessons = true
    return `${head}\n${tr(L, 'no_lessons')}`
  }
  return (
    head +
    '\n' +
    data
      .map((l) => {
        const ts = one(l.teacher_subjects)
        const who = ctx.me.role === 'teacher' ? one(ts?.groups)?.name : one(ts?.profiles)?.full_name
        return `• ${l.start_time.slice(0, 5)}–${l.end_time.slice(0, 5)} <b>${esc(one(ts?.subjects)?.name || '—')}</b>${l.room ? `, ${tr(L, 'room')} ${esc(l.room)}` : ''}${who ? `\n   ${esc(who)}` : ''}`
      })
      .join('\n')
  )
}

async function cmdToGrade(ctx) {
  const { data: hw } = await db.from('homework').select('id').eq('teacher_id', ctx.me.id)
  const ids = (hw || []).map((h) => h.id)
  if (!ids.length) return tr(ctx.lang, 'to_grade_none')
  const { count } = await db.from('homework_submissions').select('id', { count: 'exact', head: true }).in('homework_id', ids).neq('status', 'graded')
  return tr(ctx.lang, 'to_grade', { n: count || 0 })
}

async function cmdGrades(ctx) {
  const L = ctx.lang
  if (isLeader(ctx)) return staffGrades(L)
  if (ctx.me.role === 'teacher') return cmdToGrade(ctx)
  if (ctx.subject.role !== 'student') return tr(L, 'grades_only')
  const { data } = await db.from('grades').select('value, lesson_date, subjects(name)').eq('student_id', ctx.subject.id).order('lesson_date', { ascending: false }).limit(200)
  if (!data?.length) return tr(L, 'no_grades')
  const avg = Math.round(data.reduce((a, g) => a + Number(g.value), 0) / data.length)
  const mark = (v) => (v >= 90 ? '🟢' : v >= 75 ? '🟡' : v >= 50 ? '🟠' : '🔴')
  return (
    `${tr(L, 'last_grades')}${ctx.me.role === 'parent' ? ` · ${esc(ctx.subject.full_name)}` : ''}\n` +
    data
      .slice(0, 10)
      .map((g) => `${mark(Number(g.value))} ${fmtDay(g.lesson_date, L)} · ${esc(one(g.subjects)?.name || '—')}: <b>${g.value}</b>`)
      .join('\n') +
    '\n\n' + tr(L, 'avg_line', { avg, n: data.length })
  )
}

async function cmdHw(ctx) {
  const L = ctx.lang
  if (isLeader(ctx)) return staffHw(L)
  if (ctx.me.role === 'teacher') return cmdToGrade(ctx)
  const s = ctx.subject
  if (s.role !== 'student' || !s.group_id) return tr(L, 'hw_only')
  const since = new Date(Date.now() - 3 * 86400000).toISOString()
  const { data: hw } = await db.from('homework').select('id, title, due_at, subjects(name)').eq('group_id', s.group_id).gte('due_at', since).order('due_at').limit(20)
  if (!hw?.length) return tr(L, 'no_hw')
  const { data: subs } = await db.from('homework_submissions').select('homework_id, status, grade').eq('student_id', s.id).in('homework_id', hw.map((h) => h.id))
  const by = new Map((subs || []).map((x) => [x.homework_id, x]))
  const now = Date.now()
  return (
    `${tr(L, 'hw_head')}${ctx.me.role === 'parent' ? ` · ${esc(s.full_name)}` : ''}\n` +
    hw
      .map((h) => {
        const sub = by.get(h.id)
        const st = sub?.status === 'graded' ? `✅ ${sub.grade ?? ''}` : sub ? tr(L, 'st_submitted') : Date.parse(h.due_at) < now ? tr(L, 'st_overdue') : tr(L, 'st_pending')
        return `• <b>${esc(one(h.subjects)?.name || '—')}</b>: ${esc(h.title)}\n   ${tr(L, 'until', { d: fmtDue(h.due_at, L) })} — ${st}`
      })
      .join('\n')
  )
}

async function cmdEvents(ctx) {
  const { data: ev } = await db.from('events').select('id, title, starts_at, location, emoji').gt('starts_at', new Date().toISOString()).order('starts_at').limit(5)
  const L = ctx.lang
  if (!ev?.length) return { text: tr(L, 'no_upcoming') }
  const { data: going } = await db.from('event_going').select('event_id, waitlist').eq('user_id', ctx.me.id).in('event_id', ev.map((e) => e.id))
  const g = new Map((going || []).map((x) => [x.event_id, x]))
  const text =
    tr(L, 'upcoming_head') + '\n' +
    ev
      .map((e, i) => {
        const st = g.has(e.id) ? '\n   ' + tr(L, g.get(e.id).waitlist ? 'ev_wait' : 'ev_going') : ''
        return `${i + 1}. ${esc(e.emoji || '🎉')} <b>${esc(e.title)}</b>\n   ${fmtDue(e.starts_at, L)}${e.location ? ` · ${esc(e.location)}` : ''}${st}`
      })
      .join('\n')
  const rows = ev.map((e, i) => [g.has(e.id) ? { text: `${i + 1}. ${tr(L, 'ev_cancel_btn')}`, callback_data: `ev-:${e.id}` } : { text: `${i + 1}. ${tr(L, 'ev_go_btn')}`, callback_data: `ev+:${e.id}` }])
  return { text, reply_markup: { inline_keyboard: rows } }
}

const CATS = ['study', 'homework', 'messages', 'events', 'services', 'other']
function settingsView(l) {
  const L = LANGS.includes(l.lang) ? l.lang : 'ru'
  const on = (b) => (b ? '✅' : '⬜️')
  const quiet = !!(l.quiet_from && l.quiet_to)
  return {
    text:
      tr(L, 'set_head') + '\n\n' +
      tr(L, 'set_mode', { v: tr(L, l.detailed ? 'mode_detailed' : 'mode_short') }) + '\n' +
      tr(L, 'set_quiet', { v: quiet ? tr(L, 'quiet_on', { a: l.quiet_from.slice(0, 5), b: l.quiet_to.slice(0, 5) }) : tr(L, 'quiet_off') }) + '\n' +
      tr(L, 'set_lang', { v: LANG_NAMES[L] }) + '\n\n' + tr(L, 'set_tap'),
    reply_markup: {
      inline_keyboard: [
        [{ text: `${on(l.detailed)} ${tr(L, 'btn_detailed')}`, callback_data: 'set:detailed' }],
        [{ text: `${on(quiet)} ${tr(L, 'btn_quiet')}`, callback_data: 'set:quiet' }],
        [
          { text: `${on(l.morning)} ${tr(L, 'btn_morning')}`, callback_data: 'set:morning' },
          { text: `${on(l.reminders)} ${tr(L, 'btn_reminders')}`, callback_data: 'set:reminders' },
        ],
        ...CATS.map((k) => [{ text: `${on(!l.muted.includes(k))} ${tr(L, `cat_${k}`)}`, callback_data: `mute:${k}` }]),
        LANGS.map((x) => ({ text: `${x === L ? '● ' : ''}${LANG_NAMES[x]}`, callback_data: `setlang:${x}` })),
      ],
    },
  }
}
// выбор языка по команде /lang
const langPicker = (L) => ({
  text: tr(L, 'lang_pick'),
  reply_markup: { inline_keyboard: [LANGS.map((x) => ({ text: `${x === L ? '● ' : ''}${LANG_NAMES[x]}`, callback_data: `lang:${x}` }))] },
})

async function onMessage(m) {
  if (m.chat?.type !== 'private') return // только личные чаты: в группе данные увидели бы чужие
  const chatId = m.chat.id
  const text = (m.text || '').trim()
  const [cmd0, arg] = text.split(/\s+/, 2)
  const cmd = (cmd0 || '').replace(/@.*$/, '').toLowerCase()

  // ещё не подключён — отвечаем на языке Telegram-приложения
  const tgL = fromTgLang(m.from?.language_code)
  if (cmd === '/start' && arg) {
    if (!/^[0-9a-f]{32}$/.test(arg)) return send(chatId, tr(tgL, 'link_bad'))
    const { data, error } = await db.rpc('telegram_link_finish', { p_code: arg, p_chat: chatId, p_username: m.from?.username || null })
    if (error) return send(chatId, tr(tgL, 'link_fail'))
    if (!data) return send(chatId, tr(tgL, 'link_expired'))
    const L = LANGS.includes(data.lang) ? data.lang : 'ru' // язык, выбранный в портале
    const role = roleName(L, data.role)
    const who = `${data.name ? esc(data.name) : tr(L, 'account')}${role ? ` (${role})` : ''}`
    return send(chatId, `${tr(L, 'linked_ok', { who })}\n\n${HELP(L, firstName(data.name))}`)
  }

  const ctx = await linkByChat(chatId)
  if (!ctx) return send(chatId, NOT_LINKED(tgL))
  const L = ctx.lang
  switch (cmd) {
    case '/start':
    case '/help':
      return send(chatId, HELP(L, firstName(ctx.me.full_name)))
    case '/today':
      return send(chatId, await cmdToday(ctx))
    case '/tomorrow':
      return send(chatId, await cmdToday(ctx, 1))
    case '/grades':
      return send(chatId, await cmdGrades(ctx), { reply_markup: portalButton('/grades', L) })
    case '/hw':
      return send(chatId, await cmdHw(ctx), { reply_markup: portalButton('/homework', L) })
    case '/events': {
      const r = await cmdEvents(ctx)
      return send(chatId, r.text, { reply_markup: r.reply_markup })
    }
    case '/settings': {
      const v = settingsView(ctx.link)
      return send(chatId, v.text, { reply_markup: v.reply_markup })
    }
    case '/lang': {
      const v = langPicker(L)
      return send(chatId, v.text, { reply_markup: v.reply_markup })
    }
    case '/stop':
      await db.from('telegram_links').delete().eq('chat_id', chatId)
      return send(chatId, tr(L, 'stopped'))
    default:
      return send(chatId, tr(L, 'unknown') + '\n\n' + HELP(L, ''))
  }
}

async function onCallback(q) {
  const chatId = q.message?.chat?.id
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text })
  // как и сообщения: только личный чат с ботом (в группе кнопку мог бы нажать кто угодно)
  if (q.message?.chat?.type !== 'private') return answer('')
  const ctx = chatId ? await linkByChat(chatId) : null
  if (!ctx) return answer(tr(fromTgLang(q.from?.language_code), 'cb_not_linked'))
  const [kind, val] = String(q.data || '').split(':')
  const L = ctx.lang

  // смена языка: из /lang или из настроек
  if ((kind === 'lang' || kind === 'setlang') && LANGS.includes(val)) {
    const { data } = await db.from('telegram_links').update({ lang: val }).eq('user_id', ctx.link.user_id).select('*').single()
    if (data && kind === 'setlang') {
      const v = settingsView(data)
      await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: v.text, parse_mode: 'HTML', reply_markup: v.reply_markup })
    } else if (data) {
      await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: `${tr(val, 'lang_set')}\n\n${HELP(val, '')}`, parse_mode: 'HTML' })
    }
    return answer(tr(val, 'saved'))
  }

  if (kind === 'set' || kind === 'mute') {
    const l = ctx.link
    let patch = null
    if (kind === 'mute' && CATS.includes(val)) patch = { muted: l.muted.includes(val) ? l.muted.filter((x) => x !== val) : [...l.muted, val] }
    else if (kind === 'set' && val === 'quiet') patch = l.quiet_from && l.quiet_to ? { quiet_from: null, quiet_to: null } : { quiet_from: '22:00', quiet_to: '07:00' }
    else if (kind === 'set' && ['detailed', 'morning', 'reminders'].includes(val)) patch = { [val]: !l[val] }
    if (!patch) return answer('')
    const { data } = await db.from('telegram_links').update(patch).eq('user_id', l.user_id).select('*').single()
    if (data) {
      const v = settingsView(data)
      await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: v.text, parse_mode: 'HTML', reply_markup: v.reply_markup })
    }
    return answer(tr(L, 'saved'))
  }

  if (kind === 'ev+' || kind === 'ev-') {
    if (!/^[0-9a-f-]{36}$/.test(val || '')) return answer('')
    const { data: e } = await db.from('events').select('id, starts_at').eq('id', val).maybeSingle()
    if (!e || Date.parse(e.starts_at) <= Date.now()) return answer(tr(L, 'ev_started'))
    if (kind === 'ev+') {
      const { error } = await db.from('event_going').insert({ event_id: e.id, user_id: ctx.me.id })
      if (error && !/duplicate|unique/i.test(error.message)) { console.error('[bot] event_going', error.message); return answer(tr(L, 'failed')) }
    } else {
      await db.from('event_going').delete().eq('event_id', e.id).eq('user_id', ctx.me.id)
    }
    const r = await cmdEvents(ctx)
    await tg('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: r.text, parse_mode: 'HTML', reply_markup: r.reply_markup })
    return answer(tr(L, kind === 'ev+' ? 'ev_joined' : 'ev_left'))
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
async function outboxLoop() {
  for (;;) {
    try {
      const { data, error } = await db.rpc('telegram_claim', { p_limit: 20 })
      if (error) console.error('[outbox]', error.message)
      for (const n of data || []) {
        // короткий режим: ни баллов, ни имён — только раздел; подробности в портале
        const L = LANGS.includes(n.lang) ? n.lang : 'ru'
        const cat = CATS.includes(n.category) ? n.category : 'other'
        const title = trNotifTitle(n.title, L)
        const body = n.message ? trNotifMessage(clean(n.message), L, n.title) : ''
        const text = n.detailed ? `🔔 <b>${esc(title)}</b>${body ? '\n' + esc(body) : ''}` : `${tr(L, `short_${cat}`)}\n${tr(L, 'details_in_portal')}`
        const r = await send(n.chat_id, text, { reply_markup: portalButton(n.link, L) })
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
    if (!l.morning) continue
    const ctx = await linkByChat(l.chat_id)
    if (!ctx) continue
    // утром с 07:30 до 09:00 — расписание на день (если уроки есть)
    if (l.morning && a.wd <= 6 && a.hm >= '07:30' && a.hm < '09:00' && ['student', 'parent', 'teacher', ...LEADERS].includes(ctx.me.role)) {
      const text = await cmdToday(ctx)
      if (!ctx.noLessons && (await once(l.user_id, 'morning', a.date))) await send(l.chat_id, tr(ctx.lang, 'morning') + '\n\n' + text)
    }
    // сроки ДЗ, курсовой и книг теперь создаёт база (deadline_reminders_all) — они приходят сюда как обычные уведомления
  }
}
async function scheduleLoop() {
  let lastClean = ''
  for (;;) {
    try {
      if (TOKEN) await scheduleTick()
      // сроки: ДЗ за сутки, этап курсовой и возврат книги — завтра (уведомление в портал, Telegram и Web Push)
      const { error: dlErr } = await db.rpc('deadline_reminders_all')
      if (dlErr && !/Could not find|does not exist|PGRST202/.test(dlErr.message)) console.error('[deadlines]', dlErr.message)
      // «Скоро начнётся» за час — всем записавшимся (уведомление уйдёт и в портал, и сюда)
      const { error: remErr } = await db.rpc('event_reminders_all')
      if (remErr && !/Could not find|does not exist|PGRST202/.test(remErr.message)) console.error('[reminders]', remErr.message)
      const d = almaty().date
      if (d !== lastClean && TOKEN) {
        lastClean = d
        await db.rpc('telegram_cleanup')
      }
    } catch (e) {
      console.error('[schedule]', e?.message || e)
    }
    await sleep(Number(process.env.TELEGRAM_SCHEDULE_MS || 60000))
  }
}

// ---------- 4. Web Push: уведомления портала → браузер/телефон ----------
// отправляем только на адреса push-сервисов браузеров (так же проверяет база) и не дольше 10 с:
// иначе подписка с чужим адресом заставила бы бота ходить куда угодно или подвесила бы очередь
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//
async function pushLoop() {
  for (;;) {
    try {
      const { data, error } = await db.rpc('push_claim', { p_limit: 50 })
      if (error && !/Could not find|does not exist|PGRST202/.test(error.message)) console.error('[push]', error.message)
      for (const n of data || []) {
        const payload = JSON.stringify({ title: trNotifTitle(n.title, 'ru'), body: n.message ? clean(n.message) : '', link: n.link || '/dashboard', tag: `n${n.id}` })
        if (!PUSH_HOST.test(n.endpoint || '')) {
          await db.from('push_subscriptions').delete().eq('endpoint', n.endpoint)
          continue
        }
        try {
          await webpush.sendNotification({ endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } }, payload, { TTL: 86400, timeout: 10000 })
        } catch (e) {
          // подписка больше не действует (браузер отписался) — удаляем
          if (e?.statusCode === 404 || e?.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', n.endpoint)
          else console.error('[push]', e?.statusCode || '', String(e?.body || e?.message || e).slice(0, 200))
        }
      }
      if (!data?.length) await sleep(2000)
    } catch (e) {
      console.error('[push]', e?.message || e)
      await sleep(5000)
    }
  }
}

// ---------- старт ----------
if (!TOKEN) {
  console.log('Воркер уведомлений запущен без Telegram: напоминания о сроках и Web Push. Остановить: Ctrl+C')
  void Promise.all([scheduleLoop(), pushLoop()])
} else {
const me = await tg('getMe', {})
if (!me.ok) {
  console.error('Не удалось связаться с Telegram:', me.description)
  process.exit(1)
}
await tg('deleteWebhook', {}) // если раньше стоял вебхук, getUpdates не работал бы
// меню команд и описание — на трёх языках: Telegram сам покажет нужное по языку приложения (без кода — русский)
for (const L of LANGS) {
  const lc = L === 'ru' ? {} : { language_code: L }
  await tg('setMyCommands', { commands: COMMANDS[L].map(([command, description]) => ({ command, description })), ...lc })
  await tg('setMyDescription', { description: ABOUT[L].description, ...lc })
  await tg('setMyShortDescription', { short_description: ABOUT[L].short, ...lc })
}
console.log(`Бот @${me.result.username} запущен${webpush ? ' (+ Web Push)' : ''}. Остановить: Ctrl+C`)
void Promise.all([pollLoop(), outboxLoop(), scheduleLoop(), ...(webpush ? [pushLoop()] : [])])
}
