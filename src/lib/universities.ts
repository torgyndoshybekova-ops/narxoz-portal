// Вузы Казахстана, куда выпускники колледжа по IT-специальностям чаще всего идут дальше.
// Только справочные данные: условия приёма, гранты и сокращённые программы уточняются на сайте вуза.
export type University = {
  id: string
  name: string // официальное название (рус.)
  short: string
  city: 'almaty' | 'astana' | 'almaty_region'
  site: string
  focus: string[] // сильные IT-направления
  own?: boolean // свой университет — Нархоз
}

export const UNIVERSITIES: University[] = [
  { id: 'narxoz', name: 'Университет Нархоз', short: 'Narxoz', city: 'almaty', site: 'https://narxoz.kz', focus: ['IT', 'Цифровая экономика', 'Бизнес-аналитика'], own: true },
  { id: 'kbtu', name: 'Казахстанско-Британский технический университет', short: 'KBTU', city: 'almaty', site: 'https://kbtu.edu.kz', focus: ['Software Engineering', 'Computer Science', 'Data Science'] },
  { id: 'aitu', name: 'Astana IT University', short: 'AITU', city: 'astana', site: 'https://astanait.edu.kz', focus: ['Software Engineering', 'Кибербезопасность', 'Big Data'] },
  { id: 'iitu', name: 'Международный университет информационных технологий', short: 'IITU', city: 'almaty', site: 'https://iitu.edu.kz', focus: ['Программная инженерия', 'Информационные системы', 'Кибербезопасность'] },
  { id: 'sdu', name: 'SDU University (Университет имени Сулеймана Демиреля)', short: 'SDU', city: 'almaty_region', site: 'https://sdu.edu.kz', focus: ['Computer Science', 'Information Systems'] },
  { id: 'kaznu', name: 'Казахский национальный университет имени аль-Фараби', short: 'КазНУ', city: 'almaty', site: 'https://www.kaznu.kz', focus: ['Информатика', 'Математическое и компьютерное моделирование'] },
  { id: 'satbayev', name: 'Satbayev University', short: 'Satbayev', city: 'almaty', site: 'https://satbayev.university', focus: ['Программная инженерия', 'Автоматизация', 'Кибербезопасность'] },
  { id: 'aues', name: 'Алматинский университет энергетики и связи имени Гумарбека Даукеева', short: 'АУЭС', city: 'almaty', site: 'https://aues.kz', focus: ['Информационные системы', 'Телекоммуникации'] },
  { id: 'turan', name: 'Университет «Туран»', short: 'Туран', city: 'almaty', site: 'https://turan-edu.kz', focus: ['Информационные системы', 'Цифровой маркетинг'] },
  { id: 'kimep', name: 'Университет КИМЭП', short: 'KIMEP', city: 'almaty', site: 'https://www.kimep.kz', focus: ['Information Systems', 'Business Analytics'] },
  { id: 'dku', name: 'Казахстанско-Немецкий университет', short: 'DKU', city: 'almaty', site: 'https://dku.kz', focus: ['Информационные системы', 'Логистика'] },
  { id: 'nu', name: 'Назарбаев Университет', short: 'NU', city: 'astana', site: 'https://nu.edu.kz', focus: ['Computer Science', 'Robotics', 'Data Science'] },
  { id: 'enu', name: 'Евразийский национальный университет имени Л. Н. Гумилёва', short: 'ЕНУ', city: 'astana', site: 'https://enu.kz', focus: ['Информационные системы', 'Компьютерная инженерия'] },
]

export const CITIES = ['almaty', 'astana', 'almaty_region'] as const
