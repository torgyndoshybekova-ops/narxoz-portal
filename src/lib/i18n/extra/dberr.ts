import type { Rows } from './types'

// Тексты ошибок, которые приходят из триггеров БД (на русском) — показываем на языке интерфейса
export const dberr = {
  'dberr.lesson_end': ['Конец урока должен быть позже начала', 'Сабақтың аяқталуы басталуынан кейін болуы керек', 'The lesson must end after it starts'],
  'dberr.assign_missing': ['Назначение преподавателя не найдено', 'Оқытушы тағайындауы табылмады', 'Teacher assignment not found'],
  'dberr.teacher_busy': ['У преподавателя уже есть урок в это время (с {time})', 'Оқытушының бұл уақытта сабағы бар ({time} бастап)', 'The teacher already has a lesson at this time (from {time})'],
  'dberr.group_busy': ['У группы уже есть урок в это время (с {time})', 'Топтың бұл уақытта сабағы бар ({time} бастап)', 'The group already has a lesson at this time (from {time})'],
  'dberr.room_busy': ['Кабинет {room} уже занят в это время (с {time})', '{room} кабинеті бұл уақытта бос емес ({time} бастап)', 'Room {room} is already taken at this time (from {time})'],
  'dberr.reply_level': ['Ответить можно только на комментарий первого уровня к этому же мероприятию', 'Тек осы іс-шараның бірінші деңгейлі пікіріне жауап беруге болады', 'You can only reply to a top-level comment on the same event'],
  'dberr.role_admin': ['Смена роли разрешена только администратору', 'Рөлді тек әкімші өзгерте алады', 'Only an administrator can change a role'],
  'dberr.msg_long': ['Сообщение слишком длинное (максимум 4000 символов)', 'Хабарлама тым ұзын (ең көбі 4000 таңба)', 'The message is too long (4000 characters maximum)'],
  'dberr.field_locked': ['Нельзя менять поле {field} в своём профиле', 'Өз профиліңізде {field} өрісін өзгертуге болмайды', 'You cannot change the {field} field in your own profile'],
  'dberr.rl_messages': ['Слишком много сообщений. Подождите минуту.', 'Хабарламалар тым көп. Бір минут күтіңіз.', 'Too many messages. Wait a minute.'],
  'dberr.rl_comments': ['Слишком много комментариев. Подождите минуту.', 'Пікірлер тым көп. Бір минут күтіңіз.', 'Too many comments. Wait a minute.'],
  'dberr.rl_events': ['Слишком много мероприятий за час. Попробуйте позже.', 'Бір сағатта іс-шаралар тым көп. Кейінірек қайталаңыз.', 'Too many events in an hour. Try again later.'],
  'dberr.rl_requests': ['Слишком много заявок за час. Подождите.', 'Бір сағатта өтінімдер тым көп. Күте тұрыңыз.', 'Too many requests in an hour. Please wait.'],
} as const satisfies Rows
