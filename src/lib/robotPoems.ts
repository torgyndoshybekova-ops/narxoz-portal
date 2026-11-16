// Стихи, которые читает робот (на русском — во всех языках интерфейса остаются как есть): авторские — без подписи,
// классика — только общественное достояние (автор указан в author),
// и озвучка встроенным голосом браузера (Web Speech API): без файлов, включается только по кнопке.

export type Poem = { title: string; lines: string[]; author?: string }

export const POEMS: Poem[] = [
  {
    title: 'Материал',
    lines: [
      'Была битва между идеями,',
      'Не осталось места сомнениям.',
      'Улетели те, кто не видел физику,',
      'И остались там, ища метафизику.',
    ],
  },
  {
    title: 'Прозрачность',
    lines: [
      'У каждого своё горе:',
      'Кто-то делится им, кто-то — нет.',
      'Какая глубина у моря?',
      'Есть ли у глубины цвет?',
    ],
  },
  {
    title: 'Дверь',
    lines: [
      'Пытаются люди чего-то достичь,',
      'И думают: можно ль границы открыть?',
      'Но сами стремятся затвор опустить —',
      'И сидят, дожидаясь ответа от всех.',
    ],
  },
  {
    // Гёте «Ночная песнь странника» (1780) в переводе Лермонтова (1840) — общественное достояние
    title: 'Горные вершины',
    author: 'И. В. Гёте · перевод М. Ю. Лермонтова',
    lines: [
      'Горные вершины',
      'Спят во тьме ночной;',
      'Тихие долины',
      'Полны свежей мглой;',
      'Не пылит дорога,',
      'Не дрожат листы…',
      'Подожди немного,',
      'Отдохнёшь и ты.',
    ],
  },
]

// сколько показывается одна строка (мс) — карточка проявляет строки по одной
export const LINE_MS = 1600

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

// читает стих вслух русским голосом (если в системе он есть); onEnd — когда закончил или прервали
export function speakPoem(p: Poem, onEnd: () => void) {
  if (!canSpeak()) return onEnd()
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(`${p.author ? p.author.split(' · ')[0] + '. ' : ''}${p.title}. ${p.lines.join(' ')}`)
  u.lang = 'ru-RU'
  u.rate = 0.88 // чуть медленнее — это всё-таки стихи
  u.pitch = 1.2 // и чуть выше — голос робота
  const ru = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('ru'))
  if (ru) u.voice = ru
  u.onend = onEnd
  u.onerror = onEnd
  synth.speak(u)
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel()
}
