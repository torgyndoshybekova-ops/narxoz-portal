// GPA по буквенной системе (шкала 4.0) и расчёт «красного диплома».
// Пороги вынесены в константы: при необходимости их легко поменять под правила колледжа.

const SCALE: [number, number][] = [
  [95, 4.0], [90, 3.67], [85, 3.33], [80, 3.0], [75, 2.67],
  [70, 2.33], [65, 2.0], [60, 1.67], [55, 1.33], [50, 1.0],
]

export function toGpa(value: number): number {
  for (const [min, gpa] of SCALE) if (value >= min) return gpa
  return 0
}

export function averageGpa(values: number[]): number | null {
  if (!values.length) return null
  return values.reduce((s, v) => s + toGpa(v), 0) / values.length
}

export const EXCELLENT_MIN = 90 // «отлично»
export const GOOD_MIN = 75 // «хорошо» и выше
export const HONORS_SHARE = 0.75 // доля «отлично» для диплома с отличием

export interface HonorsStatus {
  total: number
  excellent: number
  belowGood: number // оценки ниже «хорошо»: пока они есть, красный диплом недоступен
  share: number // доля «отлично», 0..1
  onTrack: boolean
  needMore: number // сколько ещё «отлично» подряд нужно набрать
}

export function honorsStatus(values: number[]): HonorsStatus {
  const total = values.length
  const excellent = values.filter((v) => v >= EXCELLENT_MIN).length
  const belowGood = values.filter((v) => v < GOOD_MIN).length
  const share = total ? excellent / total : 0
  const onTrack = total > 0 && belowGood === 0 && share >= HONORS_SHARE
  // при оценках ниже «хорошо» красный диплом недоступен — «сколько осталось» не считаем
  const needMore = belowGood > 0 || share >= HONORS_SHARE ? 0 : Math.ceil(3 * total - 4 * excellent)
  return { total, excellent, belowGood, share, onTrack, needMore }
}
