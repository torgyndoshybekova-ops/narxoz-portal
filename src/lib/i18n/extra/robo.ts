import type { Rows } from './types'

// Робот-талисман
export const robo = {
  'robo.label': ['Робот Нархоз', 'Нархоз роботы', 'Narxoz robot'],
  'robo.shy1': ['Ой… не смотри!', 'Ой… қарама!', 'Oh… don’t look!'],
  'robo.shy2': ['Я просто… проверял оценки 🙈', 'Мен жай… бағаларды тексеріп жүр едім 🙈', 'I was just… checking grades 🙈'],
  'robo.shy3': ['Тсс, я тут прячусь', 'Тсс, мен осында тығылып тұрмын', 'Shh, I’m hiding here'],
  'robo.shy4': ['Ты меня нашёл!', 'Мені таптың!', 'You found me!'],
  'robo.nopeek': ['Не подсматриваем! 🙈', 'Сығаламаймыз! 🙈', 'No peeking! 🙈'],
  'robo.angry1': ['Не выключай меня! 😠', 'Мені өшірме! 😠', 'Don’t turn me off! 😠'],
  'robo.angry2': ['Я тут вообще-то работаю!', 'Мен мұнда жұмыс істеп жүрмін!', 'I’m working here, you know!'],
  'robo.hey': ['Эй! Не трогай кнопку!', 'Эй! Түймені ұстама!', 'Hey! Hands off the button!'],
  'robo.calm': ['Ладно… только больше не выключай 🥺', 'Жарайды… тек енді өшірме 🥺', 'Okay… just don’t turn me off again 🥺'],
  'robo.hi1': ['Привет! 👋', 'Сәлем! 👋', 'Hi! 👋'],
  'robo.hi2': ['Хорошего дня!', 'Күніңіз сәтті болсын!', 'Have a nice day!'],
  'robo.hi3': ['Я тут гуляю 🙂', 'Мен осында серуендеп жүрмін 🙂', 'Just taking a walk 🙂'],
  'robo.help_q': ['Нужна помощь? 🙂', 'Көмек керек пе? 🙂', 'Need some help? 🙂'],
  'robo.help_d': ['Могу отвести к ИИ-учителю — спроси его о чём угодно по учёбе.', 'ЖИ-мұғалімге апара аламын — оқу туралы кез келген сұрақ қой.', 'I can take you to the AI tutor — ask it anything about your studies.'],
  'robo.help_yes': ['Да, спросить ИИ', 'Иә, ЖИ-ден сұрау', 'Yes, ask the AI'],
  'robo.help_no': ['Нет, спасибо', 'Жоқ, рақмет', 'No, thanks'],
  'robo.help_bye': ['Хорошо! Я рядом 👋', 'Жарайды! Мен жаныңдамын 👋', 'Okay! I’m around 👋'],
  'robo.found': ['Ладно, нашёл! Нажми на меня 🙂', 'Жарайды, таптың! Маған бас 🙂', 'Okay, you found me! Tap me 🙂'],
} as const satisfies Rows
