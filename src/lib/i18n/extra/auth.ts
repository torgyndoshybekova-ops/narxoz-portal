import type { Rows } from './types'

export const auth = {
  'meta.title': ['Портал Нархоз колледжа', 'Нархоз колледжінің порталы', 'Narxoz College portal'],
  'meta.desc': ['Внутренний портал для преподавателей и студентов', 'Оқытушылар мен студенттерге арналған ішкі портал', 'Internal portal for teachers and students'],

  'forgot.err_rate': ['Слишком много запросов. Подождите около часа и попробуйте снова.', 'Сұраныс тым көп. Шамамен бір сағат күтіп, қайталап көріңіз.', 'Too many requests. Wait about an hour and try again.'],
  'forgot.err_unauth': ['Почтовый сервис ещё не настроен для этого адреса. Обратитесь к администратору.', 'Пошта қызметі бұл мекенжай үшін әлі бапталмаған. Әкімшіге хабарласыңыз.', 'The mail service is not set up for this address yet. Contact the administrator.'],
  'forgot.err_fail': ['Не удалось отправить письмо: {msg}', 'Хатты жіберу мүмкін болмады: {msg}', 'Could not send the email: {msg}'],
  'forgot.title': ['Восстановление пароля', 'Құпиясөзді қалпына келтіру', 'Password recovery'],
  'forgot.lead': ['Введите email — пришлём ссылку для сброса пароля', 'Email енгізіңіз — құпиясөзді қалпына келтіру сілтемесін жібереміз', 'Enter your email and we will send a reset link'],
  'forgot.sent': ['Письмо отправлено на {email}. Проверьте почту (и папку «Спам») и перейдите по ссылке.', 'Хат {email} мекенжайына жіберілді. Поштаны («Спам» папкасын да) тексеріп, сілтемеге өтіңіз.', 'The email was sent to {email}. Check your inbox (and Spam) and follow the link.'],
  'forgot.sending': ['Отправляем...', 'Жіберіліп жатыр...', 'Sending...'],
  'forgot.send': ['Отправить ссылку', 'Сілтемені жіберу', 'Send link'],
  'forgot.back': ['← Вернуться ко входу', '← Кіруге оралу', '← Back to sign in'],

  'reset.err_short': ['Пароль должен быть не короче 8 символов', 'Құпиясөз кемінде 8 таңбадан тұруы керек', 'The password must be at least 8 characters'],
  'reset.err_mismatch': ['Пароли не совпадают', 'Құпиясөздер сәйкес келмейді', 'Passwords do not match'],
  'reset.err_link': ['Ссылка недействительна или устарела. Запросите новую.', 'Сілтеме жарамсыз немесе ескірген. Жаңасын сұраңыз.', 'The link is invalid or has expired. Request a new one.'],
  'reset.title': ['Новый пароль', 'Жаңа құпиясөз', 'New password'],
  'reset.lead': ['Придумайте новый пароль для входа', 'Кіру үшін жаңа құпиясөз ойлап табыңыз', 'Choose a new password to sign in'],
  'reset.done': ['Пароль изменён. Переходим ко входу...', 'Құпиясөз өзгертілді. Кіру бетіне өтеміз...', 'Password changed. Taking you to sign in...'],
  'reset.new': ['Новый пароль', 'Жаңа құпиясөз', 'New password'],
  'reset.repeat': ['Повторите пароль', 'Құпиясөзді қайталаңыз', 'Repeat the password'],
  'reset.saving': ['Сохраняем...', 'Сақтап жатырмыз...', 'Saving...'],
  'reset.save': ['Сохранить пароль', 'Құпиясөзді сақтау', 'Save password'],

  'err.title': ['Что-то пошло не так', 'Бірдеңе дұрыс болмады', 'Something went wrong'],
  'err.text': ['Произошла непредвиденная ошибка. Попробуйте обновить страницу. Если ошибка повторяется, сообщите администратору.', 'Күтпеген қате орын алды. Бетті жаңартып көріңіз. Қате қайталанса, әкімшіге хабарлаңыз.', 'An unexpected error occurred. Try refreshing the page. If it keeps happening, tell the administrator.'],
  'err.retry': ['Повторить', 'Қайталау', 'Try again'],
  'err.home': ['На главную', 'Басты бетке', 'Go to home'],
  'notfound.title': ['Страница не найдена', 'Бет табылмады', 'Page not found'],
  'notfound.text': ['Такой страницы нет или она была перемещена.', 'Мұндай бет жоқ немесе ол жылжытылған.', 'This page does not exist or has been moved.'],

  'regapi.bad': ['Некорректный запрос', 'Қате сұраныс', 'Invalid request'],
  'regapi.fill': ['Заполните все поля', 'Барлық өрістерді толтырыңыз', 'Fill in all fields'],
  'regapi.email': ['Введите корректный email', 'Дұрыс email енгізіңіз', 'Enter a valid email'],
  'regapi.pass': ['Пароль должен содержать не менее {n} символов', 'Құпиясөз кемінде {n} таңбадан тұруы керек', 'The password must contain at least {n} characters'],
  'regapi.name': ['Введите корректное полное имя', 'Толық аты-жөніңізді дұрыс енгізіңіз', 'Enter a valid full name'],
  'regapi.code': ['Код приглашения недействителен, использован или истёк', 'Шақыру коды жарамсыз, қолданылған немесе мерзімі өткен', 'The invite code is invalid, already used or expired'],
  'regapi.create': ['Не удалось создать пользователя', 'Пайдаланушыны жасау мүмкін болмады', 'Could not create the user'],
} as const satisfies Rows
