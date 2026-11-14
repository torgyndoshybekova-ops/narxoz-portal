'use client'

import { useEffect, useRef, useState } from 'react'
import { Clock3, CheckCircle2, CircleCheck } from 'lucide-react'
import GradeBadge from '@/components/GradeBadge'
import { useI18n } from '@/lib/i18n/client'

// Небольшие анимации, которые объясняют, что изменилось. Отключаются при «уменьшить движение»
// и при выключенных анимациях портала (html[data-anim=off]) — см. globals.css.

const reduced = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off')

function store(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch {}
  return null
}

// Плавный счётчик от from к to за ms
export function useCountUp(to: number, from: number | null, ms = 900) {
  // null — анимации нет, показываем итоговое значение
  const [v, setV] = useState<number | null>(null)
  useEffect(() => {
    if (from === null || from === to || reduced()) return
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      const e = 1 - Math.pow(1 - k, 3) // плавное замедление в конце
      setV(k < 1 ? from + (to - from) * e : null)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, from, ms])
  return v ?? to
}

// Средний балл: досчитывает от прошлого значения (помним в браузере) до нового
export function CountUpBadge({ value, storeKey, size = 'sm' }: { value: number; storeKey: string; size?: 'sm' | 'md' }) {
  const [from, setFrom] = useState<number | null>(null)
  const [changed, setChanged] = useState(false)
  useEffect(() => {
    const prev = Number(store(`nx-avg:${storeKey}`))
    if (Number.isFinite(prev) && prev > 0 && prev !== value) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFrom(prev)
      setChanged(true)
    }
    store(`nx-avg:${storeKey}`, String(value))
  }, [value, storeKey])
  const v = useCountUp(value, from)
  return (
    <span className={`inline-flex rounded-lg ${changed ? 'avg-changed' : ''}`}>
      <GradeBadge value={Math.round(v)} size={size} />
    </span>
  )
}

// Новые оценки с прошлого визита: «проявляются» и подсвечиваются (элементы с data-grade="<id>")
export function NewGradesMark({ storeKey, items }: { storeKey: string; items: { id: string; at?: string | null }[] }) {
  useEffect(() => {
    const key = `nx-grades-seen:${storeKey}`
    const seen = store(key)
    const latest = items.reduce((m, x) => (x.at && x.at > m ? x.at : m), '')
    if (seen) {
      for (const it of items) {
        if (!it.at || it.at <= seen) continue
        document.querySelectorAll<HTMLElement>(`[data-grade="${it.id}"]`).forEach((el) => {
          el.classList.remove('grade-new')
          void el.offsetWidth // перезапуск анимации
          el.classList.add('grade-new')
        })
      }
    }
    if (latest && (!seen || latest > seen)) store(key, latest)
  }, [storeKey, items])
  return null
}

// Статус вопроса по оценке: если ответ пришёл с прошлого визита — «Ждёт ответа» плавно сменяется на «Есть ответ»,
// карточка мягко подсвечивается
export function AppealStatus({ id, status, repliedAt, storeKey }: { id: string; status: 'open' | 'answered' | 'closed'; repliedAt: string | null; storeKey: string }) {
  const { t } = useI18n()
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(status)
  useEffect(() => {
    const key = `nx-ap-seen:${storeKey}:${id}`
    const seen = store(key)
    if (status === 'answered' && repliedAt && seen !== repliedAt) {
      // сначала прежний статус, потом смена — чтобы было видно, что произошло.
      // «Видел» запоминаем только когда смена показана: если эффект перезапустится раньше, анимация повторится
      if (seen !== null && !reduced()) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setShown('open')
        const card = ref.current?.closest('article')
        const t1 = setTimeout(() => {
          setShown('answered')
          card?.classList.add('ap-fresh')
          store(key, repliedAt)
        }, 650)
        return () => clearTimeout(t1)
      }
      store(key, repliedAt)
    } else if (seen === null && repliedAt) {
      store(key, repliedAt)
    } else if (seen === null) {
      store(key, '')
    }
  }, [id, status, repliedAt, storeKey])

  const ST = {
    open: { label: t('ap.s_open'), color: '#B45309', icon: Clock3 },
    answered: { label: t('ap.s_answered'), color: '#15803D', icon: CheckCircle2 },
    closed: { label: t('ap.s_closed'), color: '#6b7280', icon: CircleCheck },
  } as const
  const s = ST[shown]
  const Icon = s.icon
  return (
    <span ref={ref} key={shown} className="ap-status inline-flex items-center gap-1 text-xs font-medium" style={{ color: s.color }}>
      <Icon size={13} /> {s.label}
    </span>
  )
}
