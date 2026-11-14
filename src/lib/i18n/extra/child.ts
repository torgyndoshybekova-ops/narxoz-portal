import type { Rows } from './types'

// Родитель: единая страница «Мой ребёнок»
export const child = {
  'nav.child': ['Мой ребёнок', 'Менің балам', 'My child'],
  'ch.title': ['Мой ребёнок', 'Менің балам', 'My child'],
  'ch.no_child': ['Ребёнок ещё не привязан к вашему профилю. Попросите его создать код для родителя в своём профиле и войдите по нему.', 'Бала әлі профиліңізге байланыстырылмаған. Одан профилінде ата-анаға арналған код жасауды сұрап, сол кодпен кіріңіз.', 'No child is linked to your profile yet. Ask them to create a parent code in their profile and sign up with it.'],
  'ch.group': ['Группа {g}', '{g} тобы', 'Group {g}'],
  'ch.curator': ['Куратор: {name}', 'Куратор: {name}', 'Curator: {name}'],
  'ch.write_curator': ['Написать куратору', 'Кураторға жазу', 'Message the curator'],
  'ch.write_child': ['Написать ребёнку', 'Балаға жазу', 'Message your child'],
  'ch.avg30': ['Средний балл за месяц', 'Айлық орташа балл', 'Average this month'],
  'ch.att30': ['Посещаемость за месяц', 'Айлық қатысу', 'Attendance this month'],
  'ch.hw_debt': ['Несданных заданий', 'Тапсырылмаған тапсырма', 'Missing homework'],
  'ch.trend_up': ['лучше, чем месяц назад', 'бір ай бұрынғыдан жақсы', 'better than last month'],
  'ch.trend_down': ['ниже, чем месяц назад', 'бір ай бұрынғыдан төмен', 'lower than last month'],
  'ch.trend_same': ['как месяц назад', 'бір ай бұрынғыдай', 'same as last month'],

  'ch.ask_title': ['О чём спросить сегодня', 'Бүгін не туралы сұрау керек', 'What to ask about today'],
  'ch.ask_sub': ['Подсказки по последним событиям — для спокойного разговора без допроса 🙂', 'Соңғы оқиғалар бойынша кеңестер — сабырлы әңгімеге 🙂', 'Hints from recent events — for a calm chat, not an interrogation 🙂'],
  'ch.ask_low': ['Спросите, что было непонятно по предмету «{s}» — оценка {v} ({d})', '«{s}» пәнінен не түсініксіз болғанын сұраңыз — баға {v} ({d})', 'Ask what was unclear in {s} — grade {v} ({d})'],
  'ch.ask_high': ['Похвалите за «{s}» — {v} баллов ({d}) 🎉', '«{s}» үшін мақтаңыз — {v} балл ({d}) 🎉', 'Praise them for {s} — {v} points ({d}) 🎉'],
  'ch.ask_absent': ['Узнайте, почему пропуск по «{s}» {d}', '{d} «{s}» сабағынан неге қалғанын біліңіз', 'Find out why they missed {s} on {d}'],
  'ch.ask_late': ['Опоздание на «{s}» {d} — всё ли в порядке утром?', '{d} «{s}» сабағына кешікті — таңертең бәрі жақсы ма?', 'Late for {s} on {d} — are mornings okay?'],
  'ch.ask_due': ['Напомните про задание «{t}» ({s}) — срок {d}', '«{t}» тапсырмасын еске салыңыз ({s}) — мерзімі {d}', 'Remind them about “{t}” ({s}) — due {d}'],
  'ch.ask_overdue': ['Не сдано задание «{t}» ({s}), срок был {d}', '«{t}» тапсырмасы тапсырылмады ({s}), мерзімі {d} болған', '“{t}” ({s}) is missing, it was due {d}'],
  'ch.ask_praise': ['Преподаватель похвалил ребёнка — спросите, за что 😊', 'Оқытушы баланы мақтады — не үшін екенін сұраңыз 😊', 'A teacher praised your child — ask what for 😊'],
  'ch.ask_calm': ['Всё спокойно. Просто спросите, как прошёл день 🙂', 'Бәрі тыныш. Күні қалай өткенін сұраңыз 🙂', 'All calm. Just ask how their day went 🙂'],

  'ch.today': ['Сегодня', 'Бүгін', 'Today'],
  'ch.next_day': ['Ближайший учебный день: {d}', 'Жақын оқу күні: {d}', 'Next school day: {d}'],
  'ch.no_lessons': ['Уроков нет', 'Сабақ жоқ', 'No classes'],
  'ch.full_schedule': ['Всё расписание', 'Толық кесте', 'Full schedule'],

  'ch.grades': ['Оценки по предметам', 'Пәндер бойынша бағалар', 'Grades by subject'],
  'ch.grades_none': ['Оценок пока нет', 'Әзірге баға жоқ', 'No grades yet'],
  'ch.all_grades': ['Все оценки', 'Барлық бағалар', 'All grades'],
  'ch.n_grades': ['оценок: {n}', 'бағалар: {n}', 'grades: {n}'],

  'ch.att': ['Посещаемость за 30 дней', '30 күндегі қатысу', 'Attendance, last 30 days'],
  'ch.att_present': ['был(а)', 'келді', 'present'],
  'ch.att_late': ['опоздал(а)', 'кешікті', 'late'],
  'ch.att_absent': ['пропуск', 'жоқ', 'absent'],
  'ch.att_excused': ['по уважительной', 'дәлелді', 'excused'],
  'ch.att_none': ['Отметок за месяц пока нет', 'Айдағы белгілер әзірге жоқ', 'No marks this month yet'],
  'ch.att_all': ['Вся посещаемость', 'Толық қатысу', 'Full attendance'],
  'ch.cert_hint': ['Болел(а)? Загрузите справку — пропуски станут уважительными', 'Ауырды ма? Анықтаманы жүктеңіз — сабақтар дәлелді болады', 'Was ill? Upload a certificate — absences become excused'],

  'ch.hw': ['Домашние задания', 'Үй тапсырмалары', 'Homework'],
  'ch.hw_none': ['Ближайших заданий нет', 'Жақын тапсырма жоқ', 'No upcoming homework'],
  'ch.hw_all': ['Все задания', 'Барлық тапсырмалар', 'All homework'],
  'ch.hw_done': ['сдано', 'тапсырылды', 'submitted'],
  'ch.hw_graded': ['оценено: {v}', 'бағаланды: {v}', 'graded: {v}'],
  'ch.hw_todo': ['не сдано', 'тапсырылмады', 'not submitted'],
  'ch.hw_overdue': ['просрочено', 'мерзімі өтті', 'overdue'],
  'ch.hw_due': ['до {d}', '{d} дейін', 'due {d}'],

  'ch.finals': ['Итоговые оценки за год', 'Жылдық қорытынды бағалар', 'Final grades this year'],
  'ch.finals_all': ['Подробнее', 'Толығырақ', 'Details'],
  'ch.sem': ['{n} сем.', '{n} сем.', 'sem {n}'],
  'ch.year': ['год', 'жыл', 'year'],

  'ch.praises': ['Похвалы', 'Мақтаулар', 'Praise'],
  'ch.praises_all': ['Все похвалы', 'Барлық мақтау', 'All praise'],

  'ch.scale': ['Как читать оценки', 'Бағаларды қалай түсінуге болады', 'How to read the grades'],
  'ch.scale_hi': ['80–100 — хорошо и отлично', '80–100 — жақсы және өте жақсы', '80–100 — good to excellent'],
  'ch.scale_mid': ['60–79 — удовлетворительно, стоит подтянуть', '60–79 — қанағаттанарлық, жақсартқан жөн', '60–79 — satisfactory, worth improving'],
  'ch.scale_lo': ['ниже 60 — тема не усвоена, нужна помощь', '60-тан төмен — тақырып меңгерілмеді, көмек керек', 'below 60 — not yet mastered, needs help'],
  'ch.scale_note': ['Оценки — по 100-балльной шкале колледжа.', 'Бағалар — колледждің 100 балдық жүйесі бойынша.', 'Grades use the college 100-point scale.'],

  'ch.teachers': ['Преподаватели', 'Оқытушылар', 'Teachers'],
  'ch.write': ['Написать', 'Жазу', 'Message'],
} as const satisfies Rows
