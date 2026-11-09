// Запускается в браузере до того, как страница станет интерактивной.
// Vercel BotID: помечает запросы к этим маршрутам невидимой проверкой «настоящий браузер».
// Сервер сверяет её в src/lib/human.ts (botIdBlocked) — только на Vercel.
import { initBotId } from 'botid/client/core'

if (process.env.NEXT_PUBLIC_BOTID === '1') {
  try {
    initBotId({
      protect: [
        { path: '/api/auth/login', method: 'POST' },
        { path: '/api/auth/register', method: 'POST' },
        { path: '/api/auth/reset-check', method: 'POST' },
      ],
    })
  } catch {
    // сбой BotID не должен ломать страницу — остаётся своя проверка
  }
}
