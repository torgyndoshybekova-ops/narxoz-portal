import type { TFn } from '@/lib/i18n/dict'

// Сообщения триггеров БД приходят на русском: подменяем их на язык интерфейса.
// Незнакомые тексты (например, технические ошибки PostgREST) возвращаются как есть.
const RULES: { re: RegExp; key: Parameters<TFn>[0]; vars?: (m: RegExpMatchArray) => Record<string, string> }[] = [
  { re: /Конец урока должен быть позже начала/, key: 'dberr.lesson_end' },
  { re: /Предзаказ недоступен для этой роли/, key: 'dberr.co_role' },
  { re: /Столовая сейчас закрыта/, key: 'dberr.co_closed' },
  { re: /Время получения — сегодня/, key: 'dberr.co_time' },
  { re: /В это время столовая не работает/, key: 'dberr.co_hours' },
  { re: /уже есть два активных заказа/, key: 'dberr.co_two' },
  { re: /Слишком много заказов за час/, key: 'dberr.co_hour' },
  { re: /три заказа не были забраны/, key: 'dberr.co_noshow' },
  { re: /Корзина пуста или слишком большая/, key: 'dberr.co_cart' },
  { re: /Количество — от 1 до 5/, key: 'dberr.co_qty' },
  { re: /Позиция закончилась или убрана/, key: 'dberr.co_gone' },
  { re: /Заранее можно заказать только/, key: 'dberr.co_cat' },
  { re: /Заказ уже готовится/, key: 'dberr.co_cancel' },
  { re: /Можно менять только статус заказа/, key: 'dberr.co_status' },
  { re: /Неверный код отметки/, key: 'dberr.ci_code' },
  { re: /Отметка на это мероприятие уже закрыта/, key: 'dberr.ci_closed' },
  { re: /Слишком много попыток/, key: 'dberr.ci_tries' },
  { re: /Отметиться на мероприятии может только студент/, key: 'dberr.ci_student' },
  { re: /Нет доступа к отметке этого мероприятия/, key: 'dberr.ci_access' },
  { re: /Мероприятие не найдено/, key: 'dberr.ci_notfound' },
  { re: /Баллы за участие может ставить только/, key: 'dberr.edu_points' },
  { re: /Слишком много (записей|карточек|отчётов|тем) за час/, key: 'dberr.spam_records' },
  { re: /Нельзя менять студента в карточке/, key: 'dberr.case_student' },
  { re: /Назначение преподавателя не найдено/, key: 'dberr.assign_missing' },
  { re: /У преподавателя уже есть урок в это время \(с (\S+?)\)/, key: 'dberr.teacher_busy', vars: (m) => ({ time: m[1] }) },
  { re: /У группы уже есть урок в это время \(с (\S+?)\)/, key: 'dberr.group_busy', vars: (m) => ({ time: m[1] }) },
  { re: /Кабинет (.+?) уже занят в это время \(с (\S+?)\)/, key: 'dberr.room_busy', vars: (m) => ({ room: m[1], time: m[2] }) },
  { re: /Ответить можно только на комментарий первого уровня/, key: 'dberr.reply_level' },
  { re: /Смена роли разрешена только администратору/, key: 'dberr.role_admin' },
  { re: /Сообщение слишком длинное/, key: 'dberr.msg_long' },
  { re: /Нельзя менять поле (\S+) в своём профиле/, key: 'dberr.field_locked', vars: (m) => ({ field: m[1] }) },
  { re: /Слишком много сообщений/, key: 'dberr.rl_messages' },
  { re: /Слишком много комментариев/, key: 'dberr.rl_comments' },
  { re: /Слишком много мероприятий/, key: 'dberr.rl_events' },
  { re: /Слишком много заявок/, key: 'dberr.rl_requests' },
  { re: /Слишком много заданий за час/, key: 'dberr.ai_assign_limit' },
  { re: /Слишком много похвал/, key: 'dberr.spam_praise' },
  { re: /Слишком много реакций/, key: 'dberr.spam_react' },
  { re: /Слишком много действий/, key: 'dberr.spam_action' },
  { re: /Слишком много сообществ/, key: 'dberr.spam_comm' },
  { re: /Слишком много новых чатов/, key: 'dberr.spam_chat' },
  { re: /Слишком много кодов/, key: 'dberr.spam_codes' },
  { re: /Слишком много заявок на дипломную/, key: 'dberr.spam_thesis' },
  { re: /Слишком много запросов книг/, key: 'dberr.spam_books' },
  { re: /Можно изменить только группу/, key: 'dberr.only_group' },
  { re: /Нельзя менять чужой профиль/, key: 'dberr.not_own' },
  { re: /_len"|value too long/, key: 'dberr.too_long' },
  { re: /profiles_avatar_url_storage/, key: 'dberr.bad_avatar' },
  { re: /Слишком много запросов к ИИ/, key: 'dberr.ai_limit' },
  { re: /Есть просроченные книги/, key: 'dberr.lib_overdue' },
  { re: /Достигнут лимит книг \((\d+)\)/, key: 'dberr.lib_limit', vars: (m) => ({ n: m[1] }) },
  { re: /Нельзя менять читателя или книгу/, key: 'dberr.lib_fixed' },
  { re: /Недопустимый переход статуса: (\S+) → (\S+)/, key: 'dberr.lib_transition', vars: (m) => ({ from: m[1], to: m[2] }) },
  { re: /Свободных экземпляров этой книги нет/, key: 'dberr.lib_no_copies' },
  { re: /Укажите срок возврата не раньше/, key: 'dberr.lib_due' },
  { re: /Экземпляров должно быть не меньше одного/, key: 'dberr.lib_copies_min' },
  { re: /Нельзя оставить меньше экземпляров, чем сейчас занято \((\d+)\)/, key: 'dberr.lib_copies_taken', vars: (m) => ({ n: m[1] }) },
]

export function dbMsg(msg: string | null | undefined, t: TFn): string {
  if (!msg) return ''
  for (const r of RULES) {
    const m = msg.match(r.re)
    if (m) return t(r.key, r.vars ? r.vars(m) : undefined)
  }
  return msg
}
