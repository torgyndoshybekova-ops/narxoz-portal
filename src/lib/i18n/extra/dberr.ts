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
  'dberr.lib_overdue': ['Есть просроченные книги: сначала верните их в библиотеку', 'Мерзімі өткен кітаптар бар: алдымен оларды кітапханаға қайтарыңыз', 'You have overdue books: return them to the library first'],
  'dberr.lib_limit': ['Достигнут лимит книг ({n})', 'Кітап лимиті жетті ({n})', 'Book limit reached ({n})'],
  'dberr.lib_fixed': ['Нельзя менять читателя или книгу в заявке', 'Өтінімде оқырманды немесе кітапты өзгертуге болмайды', 'The reader or the book of a request cannot be changed'],
  'dberr.lib_transition': ['Недопустимый переход статуса: {from} → {to}', 'Мәртебені мұндай өзгертуге болмайды: {from} → {to}', 'Invalid status change: {from} → {to}'],
  'dberr.lib_no_copies': ['Свободных экземпляров этой книги нет', 'Бұл кітаптың бос даналары жоқ', 'No free copies of this book'],
  'dberr.lib_due': ['Укажите срок возврата не раньше сегодняшнего дня', 'Қайтару мерзімін бүгіннен кешіктірмей көрсетіңіз', 'Set a return date no earlier than today'],
  'dberr.lib_copies_min': ['Экземпляров должно быть не меньше одного', 'Даналар саны біреуден кем болмауы керек', 'There must be at least one copy'],
  'dberr.lib_copies_taken': ['Нельзя оставить меньше экземпляров, чем сейчас занято ({n})', 'Қазір бос емес даналардан ({n}) аз қалдыруға болмайды', 'You cannot keep fewer copies than are currently taken ({n})'],
  'dberr.ai_limit': ['Слишком много запросов к ИИ. Попробуйте через час.', 'ЖИ-ге сұраулар тым көп. Бір сағаттан кейін көріңіз.', 'Too many AI requests. Try again in an hour.'],
  'dberr.ai_assign_limit': ['Слишком много заданий за час. Попробуйте позже.', 'Бір сағатта тапсырма тым көп. Кейінірек көріңіз.', 'Too many assignments in an hour. Try later.'],
} as const satisfies Rows
