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
} as const satisfies Rows
