// Столовая: общие типы, категории, расчёт «открыто сейчас» и пример меню.

export type CanteenStatus = 'in_stock' | 'low' | 'out'
export type CanteenCategory = 'hot' | 'soup' | 'salad' | 'bakery' | 'dessert' | 'coffee' | 'drinks' | 'snack'

export type CanteenItem = {
  id: string
  name: string
  description: string | null
  category: CanteenCategory
  price: number
  portion: string | null
  emoji: string
  status: CanteenStatus
  on_menu: boolean
  popular: boolean
  sort: number
  updated_at: string
}

export type CanteenSettings = {
  open_time: string
  close_time: string
  days: number[]
  mode: 'auto' | 'open' | 'closed'
  pay_cash: boolean
  pay_card: boolean
  pay_qr: boolean
  pay_note: string | null
  location: string | null
  announcement: string | null
}

export const CATEGORIES: { key: CanteenCategory; emoji: string; tint: string }[] = [
  { key: 'hot', emoji: '🍛', tint: '#FDE8E4' },
  { key: 'soup', emoji: '🍲', tint: '#FEF0DB' },
  { key: 'salad', emoji: '🥗', tint: '#E6F4E4' },
  { key: 'bakery', emoji: '🥐', tint: '#FBF0DC' },
  { key: 'dessert', emoji: '🍰', tint: '#FCE7F0' },
  { key: 'coffee', emoji: '☕', tint: '#EFE5DC' },
  { key: 'drinks', emoji: '🧃', tint: '#E3F0FB' },
  { key: 'snack', emoji: '🥨', tint: '#F3EEE6' },
]
export const catOf = (k: string) => CATEGORIES.find((c) => c.key === k) ?? CATEGORIES[0]

export const EMOJIS = ['🍛', '🍜', '🥟', '🍝', '🍗', '🥩', '🍚', '🍲', '🥣', '🥗', '🥙', '🌯', '🍕', '🍔', '🌭', '🥪', '🥐', '🥯', '🍞', '🥧', '🧁', '🍰', '🍩', '🍪', '🍫', '☕', '🍵', '🧋', '🥛', '🧃', '🥤', '🍎', '🍌', '🥨', '🍿']

export const fmtPrice = (p: number) => `${new Intl.NumberFormat('ru-RU').format(p)} ₸`

// время в Алматы: день недели (1 = пн … 7 = вс) и минуты от полуночи
function almatyNow(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Almaty', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1
  return { wd, min: (Number(get('hour')) % 24) * 60 + Number(get('minute')) }
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

export type OpenState = { open: boolean; closesAt?: string; opensAt?: string; soon: boolean }

export function openState(s: CanteenSettings, d: Date): OpenState {
  const o = s.open_time.slice(0, 5)
  const c = s.close_time.slice(0, 5)
  if (s.mode === 'open') return { open: true, closesAt: c, soon: false }
  if (s.mode === 'closed') return { open: false, soon: false }
  const { wd, min } = almatyNow(d)
  const today = s.days.includes(wd)
  if (today && min >= toMin(o) && min < toMin(c)) return { open: true, closesAt: c, soon: toMin(c) - min <= 30 }
  if (today && min < toMin(o)) return { open: false, opensAt: o, soon: toMin(o) - min <= 30 }
  return { open: false, soon: false }
}

// Пример меню — только для демонстрации; цены условные, настоящие вносит столовая.
export const SAMPLE_MENU: Omit<CanteenItem, 'id' | 'updated_at' | 'on_menu' | 'sort'>[] = [
  { name: 'Плов', description: 'С говядиной и морковью', category: 'hot', price: 1200, portion: '300 г', emoji: '🍛', status: 'in_stock', popular: true },
  { name: 'Лагман', description: 'Домашняя лапша, овощи', category: 'hot', price: 1300, portion: '350 г', emoji: '🍜', status: 'in_stock', popular: true },
  { name: 'Манты', description: 'Со сметаной', category: 'hot', price: 1100, portion: '4 шт', emoji: '🥟', status: 'low', popular: false },
  { name: 'Куриная котлета с пюре', description: null, category: 'hot', price: 1000, portion: '250 г', emoji: '🍗', status: 'in_stock', popular: false },
  { name: 'Борщ', description: 'Со сметаной', category: 'soup', price: 800, portion: '300 мл', emoji: '🍲', status: 'in_stock', popular: false },
  { name: 'Куриный суп с лапшой', description: null, category: 'soup', price: 700, portion: '300 мл', emoji: '🥣', status: 'in_stock', popular: false },
  { name: 'Оливье', description: null, category: 'salad', price: 600, portion: '150 г', emoji: '🥗', status: 'in_stock', popular: false },
  { name: 'Винегрет', description: null, category: 'salad', price: 500, portion: '150 г', emoji: '🥗', status: 'out', popular: false },
  { name: 'Самса', description: 'С мясом, из тандыра', category: 'bakery', price: 350, portion: '1 шт', emoji: '🥟', status: 'in_stock', popular: true },
  { name: 'Пирожок с картошкой', description: null, category: 'bakery', price: 200, portion: '1 шт', emoji: '🥐', status: 'in_stock', popular: false },
  { name: 'Баурсаки', description: null, category: 'bakery', price: 150, portion: '5 шт', emoji: '🥯', status: 'in_stock', popular: false },
  { name: 'Чак-чак', description: null, category: 'dessert', price: 400, portion: '100 г', emoji: '🍯', status: 'in_stock', popular: false },
  { name: 'Пирожное «Картошка»', description: null, category: 'dessert', price: 350, portion: '1 шт', emoji: '🍫', status: 'low', popular: false },
  { name: 'Американо', description: null, category: 'coffee', price: 500, portion: '0,3 л', emoji: '☕', status: 'in_stock', popular: false },
  { name: 'Капучино', description: 'Молочная пенка', category: 'coffee', price: 700, portion: '0,3 л', emoji: '☕', status: 'in_stock', popular: true },
  { name: 'Латте', description: null, category: 'coffee', price: 750, portion: '0,4 л', emoji: '🥛', status: 'in_stock', popular: false },
  { name: 'Раф ванильный', description: null, category: 'coffee', price: 850, portion: '0,3 л', emoji: '☕', status: 'in_stock', popular: false },
  { name: 'Какао', description: null, category: 'coffee', price: 600, portion: '0,3 л', emoji: '🍫', status: 'in_stock', popular: false },
  { name: 'Чай чёрный / зелёный', description: 'С сахаром по желанию', category: 'drinks', price: 150, portion: '0,25 л', emoji: '🍵', status: 'in_stock', popular: false },
  { name: 'Компот', description: null, category: 'drinks', price: 250, portion: '0,25 л', emoji: '🧃', status: 'in_stock', popular: false },
  { name: 'Айран', description: null, category: 'drinks', price: 300, portion: '0,25 л', emoji: '🥛', status: 'in_stock', popular: false },
]

// ---------- предзаказ ----------
export const PREORDER: CanteenCategory[] = ['coffee', 'drinks', 'bakery', 'dessert', 'snack']
export type OrderStatus = 'new' | 'preparing' | 'ready' | 'done' | 'cancelled' | 'no_show'
export type OrderLine = { id: string; name: string; emoji: string; price: number; qty: number }
export type CanteenOrder = {
  id: string
  user_id: string
  number: number
  items: OrderLine[]
  total: number
  pickup_at: string
  note: string | null
  status: OrderStatus
  created_at: string
  updated_at: string
}
export const ORDER_COLS = 'id, user_id, number, items, total, pickup_at, note, status, created_at, updated_at'
export const ACTIVE: OrderStatus[] = ['new', 'preparing', 'ready']
export const orderNo = (n: number) => `№ ${String(n).padStart(3, '0')}`
