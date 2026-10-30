import type { TFn } from '@/lib/i18n/dict'

// Сообщения триггеров БД приходят на русском: подменяем их на язык интерфейса.
// Незнакомые тексты (например, технические ошибки PostgREST) возвращаются как есть.
const RULES: { re: RegExp; key: Parameters<TFn>[0]; vars?: (m: RegExpMatchArray) => Record<string, string> }[] = [
  { re: /Конец урока должен быть позже начала/, key: 'dberr.lesson_end' },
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
]

export function dbMsg(msg: string | null | undefined, t: TFn): string {
  if (!msg) return ''
  for (const r of RULES) {
    const m = msg.match(r.re)
    if (m) return t(r.key, r.vars ? r.vars(m) : undefined)
  }
  return msg
}
