import type { Rows } from './types'

// Заставка NC: приветствия и кнопка «Показать заставку»
export const splash = {
  'splash.welcome': ['Добро пожаловать!', 'Қош келдіңіз!', 'Welcome!'],
  'splash.morning': ['Доброе утро!', 'Қайырлы таң!', 'Good morning!'],
  'splash.day': ['Добрый день!', 'Қайырлы күн!', 'Good afternoon!'],
  'splash.evening': ['Добрый вечер!', 'Қайырлы кеш!', 'Good evening!'],
  'splash.night': ['Доброй ночи!', 'Қайырлы түн!', 'Good night!'],
  'splash.newyear': ['С Новым годом! 🎄', 'Жаңа жылыңызбен! 🎄', 'Happy New Year! 🎄'],
  'splash.nauryz': ['С праздником Наурыз! 🌷', 'Наурыз мейрамы құтты болсын! 🌷', 'Happy Nauryz! 🌷'],
  'splash.sept1': ['С Днём знаний! 📚', 'Білім күні құтты болсын! 📚', 'Happy Knowledge Day! 📚'],
  'splash.indep': ['С Днём Независимости! 🇰🇿', 'Тәуелсіздік күні құтты болсын! 🇰🇿', 'Happy Independence Day! 🇰🇿'],
  'splash.title': ['Заставка', 'Заставка', 'Intro'],
  'splash.replay': ['Показать заставку', 'Заставканы көрсету', 'Show the intro'],
  'splash.replay_hint': ['Каждый раз немного по-разному. А ещё её можно вызвать тройным нажатием на логотип 😉', 'Әр жолы сәл басқаша. Оны логотипті үш рет басып та шақыруға болады 😉', 'A little different every time. You can also triple-tap the logo 😉'],
  'splash.sound_on': ['Включить звук заставки', 'Заставка дыбысын қосу', 'Turn intro sound on'],
  'splash.sound_off': ['Выключить звук заставки', 'Заставка дыбысын өшіру', 'Turn intro sound off'],
  'splash.anim_off': ['Включите анимации, чтобы посмотреть заставку', 'Заставканы көру үшін анимацияларды қосыңыз', 'Turn animations on to watch the intro'],
} as const satisfies Rows
