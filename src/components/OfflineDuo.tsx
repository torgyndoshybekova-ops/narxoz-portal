'use client'

// «В ожидании сети»: второй вариант экрана «Нет связи» — для тех, кто уже нашёл Индивида.
// Робот и Индивид сидят у голого дерева у дороги и ждут сеть (отсылка к «В ожидании Годо»; реплики свои).
// Переглядываются, смотрят на дорогу; над ними пустой значок Wi-Fi. Со временем на дереве появляется листок.
// Связь вернулась (back) — оба подпрыгивают: «Пришла!».

import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/client'
import type { Key as I18nKey } from '@/lib/i18n/dict'
import { RobotSvg } from '@/components/PortalRobot'

const SCRIPT: { who: 'r' | 'i' | 's'; key: string }[] = [
  { who: 'r', key: 'off.d1' },
  { who: 'i', key: 'off.d2' },
  { who: 'r', key: 'off.d3' },
  { who: 'i', key: 'off.d4' },
  { who: 'r', key: 'off.d5' },
  { who: 'i', key: 'off.d6' },
  { who: 'r', key: 'off.d7' },
  { who: 'i', key: 'off.d8' },
  { who: 's', key: 'off.d9' },
]
const SIZE = 32 * 3
const SIT_FRAME = 4

export default function OfflineDuo({ back }: { back: boolean }) {
  const { t } = useI18n()
  const [i, setI] = useState(0)
  const [look, setLook] = useState<{ r: number; f: 1 | -1 }>({ r: -0.7, f: -1 })

  // реплики по кругу; после «(не двигаются)» — долгая пауза
  useEffect(() => {
    if (back) return
    const cur = SCRIPT[i]
    const ms = cur.who === 's' ? 6000 : 2600 + t(cur.key as I18nKey).length * 45
    const id = setTimeout(() => setI((n) => (n + 1) % SCRIPT.length), ms)
    return () => clearTimeout(id)
  }, [i, back, t])

  // взгляды: на дорогу (влево), друг на друга, на значок сети
  useEffect(() => {
    if (back) return
    const id = setTimeout(() => {
      const roll = Math.random()
      if (roll < 0.4) setLook({ r: -0.8, f: -1 }) // оба смотрят на дорогу
      else if (roll < 0.75) setLook({ r: 0.6, f: -1 }) // друг на друга
      else setLook({ r: 0, f: 1 }) // задумались
    }, 2200 + Math.random() * 3500)
    return () => clearTimeout(id)
  }, [look, back])

  const cur = SCRIPT[i]
  const text = back ? t('off.duo_back') : t(cur.key as I18nKey)
  const who = back ? 'r' : cur.who

  return (
    <div className="od" aria-hidden>
      {/* дорога, голое дерево (листок появится не сразу), пустой Wi-Fi */}
      <svg className="od-world" viewBox="0 0 360 200">
        <path className="od-road" d="M0 178 C 90 172 200 172 360 176" />
        <g className="od-tree">
          <path d="M292 176 C 290 140 294 110 288 80" />
          <path d="M290 120 C 304 108 312 100 322 84" />
          <path d="M289 100 C 276 90 270 80 266 64" />
          <path d="M288 82 C 292 70 300 62 304 50" />
          <path d="M318 92 C 326 90 332 86 336 80" />
        </g>
        <ellipse className="od-leaf" cx="337" cy="78" rx="5" ry="3" transform="rotate(-30 337 78)" />
        <g className="od-wifi" transform="translate(178 34)">
          <path d="M-22 -2 a32 32 0 0 1 44 0" />
          <path d="M-14 6 a20 20 0 0 1 28 0" />
          <path d="M-7 13 a10 10 0 0 1 14 0" />
          <circle cx="0" cy="20" r="3" />
        </g>
      </svg>

      <div className={`od-pair${back ? ' od-back' : ''}`}>
        <div className={`od-char${who === 'r' ? ' od-talk' : ''}`}>
          {who === 'r' && <span key={back ? 'b' : i} className="od-say">{text}</span>}
          <div className="robo ip-robo-svg od-robo" data-state={back ? 'cheer' : 'idle'} style={{ ['--look' as string]: look.r }}>
            <span className="robo-3d"><RobotSvg /></span>
          </div>
        </div>
        <div className={`od-char${who === 'i' ? ' od-talk' : ''}`}>
          {who === 'i' && <span key={i} className="od-say">{text}</span>}
          <div className="ip-ind-face" style={{ transform: `scaleX(${back ? 1 : look.f})` }}>
            <div
              className={`od-ind${back ? ' od-ind-jump' : ''}`}
              style={{ width: SIZE, height: SIZE, backgroundSize: `${SIZE * 8}px ${SIZE}px`, backgroundPosition: `${-SIT_FRAME * SIZE}px 0` }}
            />
          </div>
        </div>
      </div>
      {who === 's' && !back && <span key={i} className="od-stage">{text}</span>}
    </div>
  )
}
