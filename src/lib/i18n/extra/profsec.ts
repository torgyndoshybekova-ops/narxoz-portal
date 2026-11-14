import type { Rows } from './types'

// Сворачиваемые разделы профиля
export const profSec = {
  'psec.privacy': ['О себе и приватность', 'Өзім туралы және құпиялылық', 'About & privacy'],
  'psec.privacy_hint': ['Описание и кто видит вашу активность', 'Сипаттама және белсенділігіңізді кім көреді', 'Bio and who sees your activity'],
  'psec.look': ['Оформление', 'Безендіру', 'Appearance'],
  'psec.look_hint': ['Язык, фон, робот и заставка', 'Тіл, фон, робот және заставка', 'Language, background, robot and intro'],
  'psec.notify': ['Уведомления', 'Хабарламалар', 'Notifications'],
  'psec.notify_hint': ['Telegram, push и приложение на телефон', 'Telegram, push және телефонға қосымша', 'Telegram, push and the phone app'],
  'psec.security': ['Безопасность и аккаунт', 'Қауіпсіздік және аккаунт', 'Security & account'],
  'psec.security_hint': ['Двухфакторный вход, имя и пароль', 'Екі факторлы кіру, аты және құпиясөз', 'Two-factor sign-in, name and password'],
} as const satisfies Rows
