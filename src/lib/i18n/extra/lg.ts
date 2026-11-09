import type { Rows } from './types'

// Защита входа
export const lg = {
  'lg.forgot_big': ['Забыли пароль?', 'Құпиясөзді ұмыттыңыз ба?', 'Forgot your password?'],
  'lg.forgot_sub': ['Восстановите его по почте — это быстрее, чем угадывать.', 'Поштамен қалпына келтіріңіз — тапқаннан тезірек.', 'Reset it by email — faster than guessing.'],
  'lg.left': ['Осталось попыток: {n}', 'Қалған әрекет: {n}', 'Attempts left: {n}'],
  'lg.locked_title': ['Вход временно закрыт', 'Кіру уақытша жабық', 'Sign-in temporarily locked'],
  'lg.locked_sub': ['10 неверных паролей подряд. Чтобы никто не подобрал пароль, вход в этот аккаунт закрыт на 15 минут.', 'Қатарынан 10 қате құпиясөз. Ешкім құпиясөзді таппауы үшін бұл аккаунтқа кіру 15 минутқа жабылды.', '10 wrong passwords in a row. To stop password guessing, this account is locked for 15 minutes.'],
  'lg.unlocked': ['Можно попробовать снова', 'Қайта көруге болады', 'You can try again'],
  'lg.unlocked_sub': ['Время блокировки прошло.', 'Бұғаттау уақыты өтті.', 'The lock has expired.'],
  'lg.reset': ['Восстановить пароль', 'Құпиясөзді қалпына келтіру', 'Reset password'],
  'lg.ok': ['Понятно', 'Түсінікті', 'Got it'],
  'lg.try_again': ['Войти снова', 'Қайта кіру', 'Sign in again'],
  'lg.why': ['Это защита вашего аккаунта от подбора пароля.', 'Бұл — аккаунтыңызды құпиясөзді таңдаудан қорғау.', 'This protects your account from password guessing.'],
  'lg.ip': ['Слишком много неудачных входов с этого устройства. Подождите 15 минут.', 'Бұл құрылғыдан сәтсіз кіру тым көп. 15 минут күтіңіз.', 'Too many failed sign-ins from this device. Wait 15 minutes.'],
  'lg.bot': ['Не удалось проверить браузер. Обновите страницу и попробуйте ещё раз.', 'Браузерді тексеру мүмкін болмады. Бетті жаңартып, қайталаңыз.', 'We couldn’t verify your browser. Refresh the page and try again.'],
  'lg.network': ['Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.', 'Сервермен байланыс жоқ. Интернетті тексеріп, қайталаңыз.', 'No connection to the server. Check the internet and try again.'],
} as const satisfies Rows
