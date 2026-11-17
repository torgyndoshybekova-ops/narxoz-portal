// Пасхалки робота: секреты, праздники, редкий золотой робот. Всё хранится только в этом браузере.
//   konami — на клавиатуре ↑ ↑ ↓ ↓ ← → ← → B A: дискотека
//   word   — набрать «narxoz» / «нархоз» (не в поле ввода): робот радуется
//   dizzy  — очень быстро нажать на робота 7 раз: кружится голова
//   fling  — в профиле резко бросить робота: приземляется с кружащейся головой
//   golden — редкий золотой робот (примерно один визит из 40)
//   owl    — зайти в портал глубокой ночью (00:00–04:59)
//   okc    — набрать «ok computer» / «radiohead» / «ок компьютер»: отсылка к альбому OK Computer (1997) —
//            только названия песен и свои фразы (без строк из песен и без обложки), робот «глючит»
// Отдельно от семи секретов (не входит в счётчик): набрать «индивид» / «individ» — приходит Индивид,
// второй (пиксельный) питомец; набрать ещё раз — уходит. Помним в этом браузере.
// На телефоне: 12 быстрых нажатий на робота (после 7-го у него кружится голова — не останавливаться).

export const SECRETS = ['konami', 'word', 'dizzy', 'fling', 'golden', 'owl', 'okc'] as const
export type SecretId = (typeof SECRETS)[number]
const KEY = 'robo-secrets'

export function foundSecrets(): SecretId[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((x): x is SecretId => (SECRETS as readonly string[]).includes(x)) : []
  } catch {
    return []
  }
}

// отметить секрет; isNew — найден впервые
export function markSecret(id: SecretId): { isNew: boolean; n: number; total: number } {
  const have = foundSecrets()
  if (have.includes(id)) return { isNew: false, n: have.length, total: SECRETS.length }
  const next = [...have, id]
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
  return { isNew: true, n: next.length, total: SECRETS.length }
}

// ↑ ↑ ↓ ↓ ← → ← → B A
const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a']
const WORDS = ['narxoz', 'нархоз']
const OKC = ['okcomputer', 'ok computer', 'radiohead', 'ок компьютер', 'окей компьютер']
const INDIVID = ['индивид', 'individ']

// следит за нажатыми клавишами и говорит, что набрали секрет
export function secretKeyTracker() {
  let keys: string[] = []
  let text = ''
  return (key: string, code: string): 'konami' | 'word' | 'okc' | 'individ' | null => {
    // B и A — по физической клавише, чтобы работало и в русской раскладке (И/Ф)
    const k = code === 'KeyB' ? 'b' : code === 'KeyA' ? 'a' : key.toLowerCase()
    keys = [...keys, k].slice(-KONAMI.length)
    if (keys.join() === KONAMI.join()) {
      keys = []
      return 'konami'
    }
    if (key.length === 1) {
      text = (text + key.toLowerCase()).slice(-16)
      if (OKC.some((w) => text.endsWith(w))) {
        text = ''
        return 'okc'
      }
      if (INDIVID.some((w) => text.endsWith(w))) {
        text = ''
        return 'individ'
      }
      if (WORDS.some((w) => text.endsWith(w))) {
        text = ''
        return 'word'
      }
    }
    return null
  }
}

// праздник сегодня (по Алматы) — робот поздравляет один раз в день
export type Holiday = 'newyear' | 'mar8' | 'nauryz' | 'may9' | 'sept1' | 'teacher' | 'republic' | 'indep'
export function holidayToday(d: Date = new Date()): Holiday | null {
  const a = new Date(d.getTime() + 5 * 3600_000) // Алматы, UTC+5
  const m = a.getUTCMonth() + 1
  const day = a.getUTCDate()
  if ((m === 12 && day >= 25) || (m === 1 && day <= 7)) return 'newyear'
  if (m === 3 && day === 8) return 'mar8'
  if (m === 3 && day >= 21 && day <= 23) return 'nauryz'
  if (m === 5 && day === 9) return 'may9'
  if (m === 9 && day === 1) return 'sept1'
  if (m === 10 && day === 25) return 'republic'
  if (m === 12 && day === 16) return 'indep'
  if (m === 10) {
    // День учителя — первое воскресенье октября (и день до/после: в воскресенье в портал заходят редко)
    const firstSun = 1 + ((7 - new Date(Date.UTC(a.getUTCFullYear(), 9, 1)).getUTCDay()) % 7)
    if (Math.abs(day - firstSun) <= 1) return 'teacher'
  }
  return null
}

// зима — вокруг робота падает снег
export function isWinter(d: Date = new Date()): boolean {
  const m = new Date(d.getTime() + 5 * 3600_000).getUTCMonth() + 1
  return m === 12 || m === 1 || m === 2
}

// золотой робот: решается один раз за визит (вкладку), чтобы не мигал между страницами
export function goldenVisit(): boolean {
  try {
    let v = sessionStorage.getItem('robo-golden')
    if (v === null) {
      v = Math.random() < 1 / 40 ? '1' : '0'
      sessionStorage.setItem('robo-golden', v)
    }
    return v === '1'
  } catch {
    return false
  }
}

export function owlHour(d: Date = new Date()): boolean {
  return new Date(d.getTime() + 5 * 3600_000).getUTCHours() < 5
}

// праздник уже поздравляли сегодня?
export function holidayOnce(h: Holiday): boolean {
  const key = `${h}:${new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)}`
  try {
    if (localStorage.getItem('robo-holiday') === key) return false
    localStorage.setItem('robo-holiday', key)
  } catch {}
  return true
}

// Индивид: позван ли (true), прогнан (false) или ещё не найден (null)
const IND_KEY = 'robo-individ'
export function individState(): boolean | null {
  try {
    const v = localStorage.getItem(IND_KEY)
    return v === '1' ? true : v === '0' ? false : null
  } catch {
    return null
  }
}
export function setIndivid(v: boolean) {
  try {
    localStorage.setItem(IND_KEY, v ? '1' : '0')
  } catch {}
}
