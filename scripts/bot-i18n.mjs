// Тексты Telegram-бота на трёх языках. Язык чата хранится в telegram_links.lang (ru | kk | en).
// Ключ → { ru, kk, en }; {name} и т.п. подставляются функцией tr().

export const LANGS = ['ru', 'kk', 'en']
export const LANG_NAMES = { ru: 'Русский', kk: 'Қазақша', en: 'English' }
export const LOCALE = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' }
export const DAYS = {
  ru: ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'],
  kk: ['', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі', 'жексенбі'],
  en: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
}
// язык Telegram-клиента → язык бота (для тех, кто ещё не подключён)
export const fromTgLang = (code) => (String(code || '').startsWith('kk') ? 'kk' : String(code || '').startsWith('en') ? 'en' : 'ru')

const T = {
  hello: { ru: 'Здравствуйте, {name}! ', kk: 'Сәлеметсіз бе, {name}! ', en: 'Hello, {name}! ' },
  help: {
    ru: 'Я бот портала <b>Narxoz</b>.\n\nСюда приходят уведомления портала: оценки, посещаемость, задания, сообщения, мероприятия, библиотека, столовая.\n\n/today — расписание на сегодня\n/tomorrow — на завтра\n/grades — последние оценки\n/hw — домашние задания\n/events — мероприятия\n/settings — настройки уведомлений\n/lang — язык\n/stop — отключить бота',
    kk: 'Мен <b>Narxoz</b> порталының ботымын.\n\nМұнда портал хабарламалары келеді: бағалар, сабаққа қатысу, тапсырмалар, хабарламалар, іс-шаралар, кітапхана, асхана.\n\n/today — бүгінгі кесте\n/tomorrow — ертеңгі кесте\n/grades — соңғы бағалар\n/hw — үй тапсырмалары\n/events — іс-шаралар\n/settings — хабарлама баптаулары\n/lang — тіл\n/stop — ботты өшіру',
    en: 'I’m the <b>Narxoz</b> portal bot.\n\nPortal notifications arrive here: grades, attendance, assignments, messages, events, library and canteen.\n\n/today — today’s schedule\n/tomorrow — tomorrow’s schedule\n/grades — latest grades\n/hw — homework\n/events — events\n/settings — notification settings\n/lang — language\n/stop — turn off the bot',
  },
  not_linked: {
    ru: 'Этот чат ещё не подключён к порталу.\n\nОткройте портал → <b>Профиль</b> → <b>Telegram</b> → «Подключить Telegram». Бот откроется сам, и уведомления начнут приходить сюда.',
    kk: 'Бұл чат порталға әлі қосылмаған.\n\nПорталды ашыңыз → <b>Профиль</b> → <b>Telegram</b> → «Telegram-ды қосу». Бот өзі ашылады да, хабарламалар осында келе бастайды.',
    en: 'This chat isn’t connected to the portal yet.\n\nOpen the portal → <b>Profile</b> → <b>Telegram</b> → “Connect Telegram”. The bot will open by itself and notifications will start arriving here.',
  },
  role_admin: { ru: 'администратор', kk: 'әкімші', en: 'administrator' },
  role_director: { ru: 'директор', kk: 'директор', en: 'director' },
  role_deputy: { ru: 'заместитель по учебной работе', kk: 'оқу ісі жөніндегі орынбасар', en: 'deputy director for academics' },
  role_educator: { ru: 'заместитель по воспитательной работе', kk: 'тәрбие ісі жөніндегі орынбасар', en: 'deputy director for student affairs' },
  role_registrar: { ru: 'регистратор', kk: 'тіркеуші', en: 'registrar' },
  role_teacher: { ru: 'преподаватель', kk: 'оқытушы', en: 'teacher' },
  role_student: { ru: 'студент', kk: 'студент', en: 'student' },
  role_parent: { ru: 'родитель', kk: 'ата-ана', en: 'parent' },
  today: { ru: 'Сегодня', kk: 'Бүгін', en: 'Today' },
  tomorrow: { ru: 'Завтра', kk: 'Ертең', en: 'Tomorrow' },
  college: { ru: 'колледж', kk: 'колледж', en: 'college' },
  lessons_count: { ru: 'Уроков по расписанию: <b>{n}</b>', kk: 'Кесте бойынша сабақ: <b>{n}</b>', en: 'Classes scheduled: <b>{n}</b>' },
  events_head: { ru: 'Мероприятия:', kk: 'Іс-шаралар:', en: 'Events:' },
  no_events_day: { ru: 'Мероприятий нет.', kk: 'Іс-шаралар жоқ.', en: 'No events.' },
  week_head: { ru: '<b>Колледж за 7 дней</b>', kk: '<b>Колледж: соңғы 7 күн</b>', en: '<b>College, last 7 days</b>' },
  grades_given: { ru: 'Оценок поставлено: <b>{n}</b>', kk: 'Қойылған бағалар: <b>{n}</b>', en: 'Grades given: <b>{n}</b>' },
  avg_part: { ru: ' · средний балл <b>{n}</b>', kk: ' · орташа балл <b>{n}</b>', en: ' · average <b>{n}</b>' },
  low: { ru: 'Неудовлетворительных (ниже 50): <b>{n}</b>', kk: 'Қанағаттанарлықсыз (50-ден төмен): <b>{n}</b>', en: 'Failing (below 50): <b>{n}</b>' },
  attendance: { ru: 'Посещаемость: <b>{v}</b>', kk: 'Сабаққа қатысу: <b>{v}</b>', en: 'Attendance: <b>{v}</b>' },
  absences: { ru: ' ({n} пропусков)', kk: ' ({n} рет қатыспаған)', en: ' ({n} absences)' },
  hw_head_college: { ru: '<b>Домашние задания</b> · колледж', kk: '<b>Үй тапсырмалары</b> · колледж', en: '<b>Homework</b> · college' },
  hw_due_week: { ru: 'Со сроком на этой неделе: <b>{n}</b>', kk: 'Мерзімі осы аптада: <b>{n}</b>', en: 'Due this week: <b>{n}</b>' },
  hw_to_check: { ru: 'Сданных работ ждут проверки: <b>{n}</b>', kk: 'Тексеруді күтіп тұрған жұмыстар: <b>{n}</b>', en: 'Submitted work awaiting review: <b>{n}</b>' },
  sched_only: { ru: 'Расписание есть у студентов, родителей и преподавателей.', kk: 'Кесте студенттерде, ата-аналарда және оқытушыларда бар.', en: 'The schedule is available to students, parents and teachers.' },
  sched_err: { ru: 'Не удалось получить расписание, попробуйте позже.', kk: 'Кестені алу мүмкін болмады, кейінірек көріңіз.', en: 'Couldn’t load the schedule, please try later.' },
  no_lessons: { ru: 'Уроков нет 🎉', kk: 'Сабақ жоқ 🎉', en: 'No classes 🎉' },
  room: { ru: 'ауд.', kk: 'ауд.', en: 'room' },
  to_grade_none: { ru: 'Работ на проверку нет.', kk: 'Тексеретін жұмыс жоқ.', en: 'Nothing to review.' },
  to_grade: { ru: 'Работ ждут проверки: <b>{n}</b>', kk: 'Тексеруді күтіп тұрған жұмыстар: <b>{n}</b>', en: 'Work awaiting review: <b>{n}</b>' },
  grades_only: { ru: 'Оценки есть у студентов и их родителей.', kk: 'Бағалар студенттерде және олардың ата-аналарында бар.', en: 'Grades are available to students and their parents.' },
  no_grades: { ru: 'Оценок пока нет.', kk: 'Әзірге баға жоқ.', en: 'No grades yet.' },
  last_grades: { ru: '<b>Последние оценки</b>', kk: '<b>Соңғы бағалар</b>', en: '<b>Latest grades</b>' },
  avg_line: { ru: 'Средний балл: <b>{avg}</b> (по {n} оценкам)', kk: 'Орташа балл: <b>{avg}</b> ({n} баға бойынша)', en: 'Average: <b>{avg}</b> (from {n} grades)' },
  hw_only: { ru: 'Задания есть у студентов и их родителей.', kk: 'Тапсырмалар студенттерде және олардың ата-аналарында бар.', en: 'Assignments are available to students and their parents.' },
  no_hw: { ru: 'Заданий нет.', kk: 'Тапсырма жоқ.', en: 'No assignments.' },
  hw_head: { ru: '<b>Домашние задания</b>', kk: '<b>Үй тапсырмалары</b>', en: '<b>Homework</b>' },
  st_submitted: { ru: '📤 сдано', kk: '📤 тапсырылды', en: '📤 submitted' },
  st_overdue: { ru: '❗ не сдано, срок прошёл', kk: '❗ тапсырылмаған, мерзімі өтті', en: '❗ not submitted, overdue' },
  st_pending: { ru: '⏳ не сдано', kk: '⏳ тапсырылмаған', en: '⏳ not submitted' },
  until: { ru: 'до {d}', kk: 'мерзімі {d}', en: 'due {d}' },
}

Object.assign(T, {
  no_upcoming: { ru: 'Ближайших мероприятий нет.', kk: 'Жақын арада іс-шара жоқ.', en: 'No upcoming events.' },
  upcoming_head: { ru: '<b>Ближайшие мероприятия</b>', kk: '<b>Жақындағы іс-шаралар</b>', en: '<b>Upcoming events</b>' },
  ev_wait: { ru: '⏳ вы в очереди', kk: '⏳ сіз кезектесіз', en: '⏳ you’re on the waitlist' },
  ev_going: { ru: '✅ вы записаны', kk: '✅ сіз жазылдыңыз', en: '✅ you’re registered' },
  ev_cancel_btn: { ru: 'Отменить запись', kk: 'Жазылудан бас тарту', en: 'Cancel registration' },
  ev_go_btn: { ru: 'Пойду', kk: 'Барамын', en: 'I’m going' },
  ev_started: { ru: 'Мероприятие уже началось', kk: 'Іс-шара басталып кетті', en: 'The event has already started' },
  ev_joined: { ru: 'Записал', kk: 'Жазылдыңыз', en: 'You’re registered' },
  ev_left: { ru: 'Запись отменена', kk: 'Жазылу тоқтатылды', en: 'Registration cancelled' },
  failed: { ru: 'Не получилось: ', kk: 'Болмады: ', en: 'Failed: ' },
  cat_study: { ru: '📚 Учёба', kk: '📚 Оқу', en: '📚 Studies' },
  cat_homework: { ru: '📝 Задания', kk: '📝 Тапсырмалар', en: '📝 Assignments' },
  cat_messages: { ru: '💬 Сообщения', kk: '💬 Хабарламалар', en: '💬 Messages' },
  cat_events: { ru: '🎉 Мероприятия', kk: '🎉 Іс-шаралар', en: '🎉 Events' },
  cat_services: { ru: '🏪 Библиотека и столовая', kk: '🏪 Кітапхана және асхана', en: '🏪 Library and canteen' },
  cat_other: { ru: '🔔 Прочее', kk: '🔔 Басқа', en: '🔔 Other' },
  set_head: { ru: '<b>Настройки уведомлений</b>', kk: '<b>Хабарлама баптаулары</b>', en: '<b>Notification settings</b>' },
  set_mode: { ru: 'Уведомления: {v}', kk: 'Хабарламалар: {v}', en: 'Notifications: {v}' },
  mode_detailed: { ru: 'подробные (оценка, предмет, текст сообщения)', kk: 'толық (баға, пән, хабарлама мәтіні)', en: 'detailed (grade, subject, message text)' },
  mode_short: { ru: 'короткие — без баллов и имён', kk: 'қысқа — балсыз және атсыз', en: 'short — no scores or names' },
  set_quiet: { ru: 'Тихие часы: {v}', kk: 'Тыныш сағаттар: {v}', en: 'Quiet hours: {v}' },
  quiet_on: { ru: '{a}–{b}, сообщения придут после', kk: '{a}–{b}, хабарламалар кейін келеді', en: '{a}–{b}, messages arrive afterwards' },
  quiet_off: { ru: 'выключены', kk: 'өшірулі', en: 'off' },
  set_lang: { ru: 'Язык: {v}', kk: 'Тіл: {v}', en: 'Language: {v}' },
  set_tap: { ru: 'Нажмите, чтобы переключить:', kk: 'Ауыстыру үшін басыңыз:', en: 'Tap to toggle:' },
  btn_detailed: { ru: 'Подробные уведомления', kk: 'Толық хабарламалар', en: 'Detailed notifications' },
  btn_quiet: { ru: 'Тихие часы 22:00–07:00', kk: 'Тыныш сағаттар 22:00–07:00', en: 'Quiet hours 22:00–07:00' },
  btn_morning: { ru: 'Утром расписание', kk: 'Таңертең кесте', en: 'Morning schedule' },
  btn_reminders: { ru: 'Напоминать о сроках', kk: 'Мерзімді еске салу', en: 'Deadline reminders' },
  saved: { ru: 'Сохранено', kk: 'Сақталды', en: 'Saved' },
  lang_pick: { ru: 'Выберите язык уведомлений:', kk: 'Хабарламалар тілін таңдаңыз:', en: 'Choose the notification language:' },
  lang_set: { ru: 'Язык уведомлений: русский', kk: 'Хабарламалар тілі: қазақша', en: 'Notification language: English' },
  link_bad: { ru: 'Ссылка устарела. Откройте «Подключить Telegram» в профиле ещё раз.', kk: 'Сілтеменің мерзімі өтті. Профильде «Telegram-ды қосу» батырмасын қайта басыңыз.', en: 'This link has expired. Open “Connect Telegram” in your profile again.' },
  link_fail: { ru: 'Не получилось подключить, попробуйте позже.', kk: 'Қосу мүмкін болмады, кейінірек көріңіз.', en: 'Couldn’t connect, please try later.' },
  link_expired: { ru: 'Ссылка устарела (действует 10 минут). Откройте «Подключить Telegram» в профиле ещё раз.', kk: 'Сілтеменің мерзімі өтті (10 минут жарамды). Профильде «Telegram-ды қосу» батырмасын қайта басыңыз.', en: 'This link has expired (it’s valid for 10 minutes). Open “Connect Telegram” in your profile again.' },
  linked_ok: { ru: '✅ Готово! Telegram подключён к порталу: {who}.', kk: '✅ Дайын! Telegram порталға қосылды: {who}.', en: '✅ Done! Telegram is connected to the portal: {who}.' },
  account: { ru: 'аккаунт', kk: 'аккаунт', en: 'account' },
  stopped: { ru: 'Бот отключён, уведомления больше не придут. Подключить снова можно в профиле портала.', kk: 'Бот өшірілді, хабарламалар енді келмейді. Портал профилінде қайта қосуға болады.', en: 'The bot is turned off and notifications will stop. You can connect again in your portal profile.' },
  unknown: { ru: 'Не понял команду.', kk: 'Команданы түсінбедім.', en: 'I didn’t understand that command.' },
  cb_not_linked: { ru: 'Чат не подключён к порталу', kk: 'Чат порталға қосылмаған', en: 'This chat isn’t connected to the portal' },
  open_portal: { ru: 'Открыть в портале', kk: 'Порталда ашу', en: 'Open in portal' },
  short_study: { ru: '📚 Новое по учёбе: оценка или посещаемость', kk: '📚 Оқу бойынша жаңалық: баға немесе сабаққа қатысу', en: '📚 Study update: a grade or attendance' },
  short_homework: { ru: '📝 Новое по домашним заданиям', kk: '📝 Үй тапсырмалары бойынша жаңалық', en: '📝 Homework update' },
  short_messages: { ru: '💬 Новое сообщение', kk: '💬 Жаңа хабарлама', en: '💬 New message' },
  short_events: { ru: '🎉 Новое о мероприятиях', kk: '🎉 Іс-шаралар туралы жаңалық', en: '🎉 Events update' },
  short_services: { ru: '🏪 Новое: библиотека или столовая', kk: '🏪 Жаңалық: кітапхана немесе асхана', en: '🏪 Library or canteen update' },
  short_other: { ru: '🔔 Новое уведомление', kk: '🔔 Жаңа хабарлама', en: '🔔 New notification' },
  details_in_portal: { ru: 'Подробности — в портале.', kk: 'Толығырақ — порталда.', en: 'Details are in the portal.' },
  morning: { ru: '☀️ Доброе утро!', kk: '☀️ Қайырлы таң!', en: '☀️ Good morning!' },
  due_soon: {
    ru: '⏰ Скоро срок{who}: <b>{subj}</b> — {title}\nдо {due}, работа ещё не сдана.',
    kk: '⏰ Мерзімі жақын{who}: <b>{subj}</b> — {title}\nмерзімі {due}, жұмыс әлі тапсырылмаған.',
    en: '⏰ Due soon{who}: <b>{subj}</b> — {title}\ndue {due}, not submitted yet.',
  },
})

/** Текст по ключу на языке lang; {x} — из vars */
export function tr(lang, key, vars = {}) {
  const row = T[key]
  if (!row) return key
  const s = row[lang] ?? row.ru
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`))
}

// меню команд и описание бота — для каждого языка (Telegram показывает по языку приложения)
export const COMMANDS = {
  ru: [['today', 'Расписание на сегодня'], ['tomorrow', 'Расписание на завтра'], ['grades', 'Последние оценки'], ['hw', 'Домашние задания'], ['events', 'Мероприятия'], ['settings', 'Настройки уведомлений'], ['lang', 'Язык / Тіл / Language'], ['stop', 'Отключить бота']],
  kk: [['today', 'Бүгінгі кесте'], ['tomorrow', 'Ертеңгі кесте'], ['grades', 'Соңғы бағалар'], ['hw', 'Үй тапсырмалары'], ['events', 'Іс-шаралар'], ['settings', 'Хабарлама баптаулары'], ['lang', 'Тіл / Язык / Language'], ['stop', 'Ботты өшіру']],
  en: [['today', 'Today’s schedule'], ['tomorrow', 'Tomorrow’s schedule'], ['grades', 'Latest grades'], ['hw', 'Homework'], ['events', 'Events'], ['settings', 'Notification settings'], ['lang', 'Language / Тіл / Язык'], ['stop', 'Turn off the bot']],
}
export const ABOUT = {
  ru: {
    description: 'Официальный бот портала Narxoz College.\n\nУведомления портала в Telegram: оценки, посещаемость, домашние задания, сообщения, мероприятия, библиотека и столовая. Расписание на день и напоминания о сроках.\n\nЧтобы подключиться: портал → Профиль → Telegram → «Подключить Telegram».',
    short: 'Уведомления портала Narxoz College: оценки, задания, сообщения, мероприятия.',
  },
  kk: {
    description: 'Narxoz College порталының ресми боты.\n\nПортал хабарламалары Telegram-да: бағалар, сабаққа қатысу, үй тапсырмалары, хабарламалар, іс-шаралар, кітапхана және асхана. Күнделікті кесте және мерзімдер туралы еске салу.\n\nҚосылу үшін: портал → Профиль → Telegram → «Telegram-ды қосу».',
    short: 'Narxoz College портал хабарламалары: бағалар, тапсырмалар, хабарламалар, іс-шаралар.',
  },
  en: {
    description: 'The official bot of the Narxoz College portal.\n\nPortal notifications in Telegram: grades, attendance, homework, messages, events, library and canteen. Daily schedule and deadline reminders.\n\nTo connect: portal → Profile → Telegram → “Connect Telegram”.',
    short: 'Narxoz College portal notifications: grades, assignments, messages, events.',
  },
}
