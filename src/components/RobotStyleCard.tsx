'use client'

import { useRef, useState, useSyncExternalStore } from 'react'
import { Shuffle, RotateCcw } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'
import { RobotSvg } from '@/components/PortalRobot'
import { COLORS, DEFAULT_SKIN, GLASSES, HATS, NECKS, PALETTE, saveRoboSkin, useRoboSkin, type RoboSkin } from '@/lib/robotSkin'

// Профиль: внешний вид робота-талисмана. Превью сразу показывает выбор и радуется обновке;
// гуляющий робот внизу экрана тоже переодевается мгновенно (событие robo-skin-change).

const subAnim = (cb: () => void) => {
  window.addEventListener('portal-anim-change', cb)
  return () => window.removeEventListener('portal-anim-change', cb)
}
const animOffNow = () => {
  try {
    return localStorage.getItem('portal-anim') === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

const HAT_KEYS: Record<RoboSkin['hat'], Key> = { none: 'robo.opt_none', grad: 'robo.hat_grad', beanie: 'robo.hat_beanie', cap: 'robo.hat_cap', crown: 'robo.hat_crown', party: 'robo.hat_party' }
const GL_KEYS: Record<RoboSkin['glasses'], Key> = { none: 'robo.opt_none', sun: 'robo.gl_sun', round: 'robo.gl_round' }
const NECK_KEYS: Record<RoboSkin['neck'], Key> = { none: 'robo.opt_none', bow: 'robo.neck_bow', scarf: 'robo.neck_scarf' }
const COL_KEYS: Record<RoboSkin['color'], Key> = { red: 'robo.col_red', blue: 'robo.col_blue', green: 'robo.col_green', violet: 'robo.col_violet', gold: 'robo.col_gold' }

function Chips<T extends string>({ label, list, value, names, onPick }: { label: string; list: readonly T[]; value: T; names: Record<T, Key>; onPick: (v: T) => void }) {
  const { t } = useI18n()
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-xs font-medium text-gray-500">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {list.map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={v === value}
            onClick={() => onPick(v)}
            className="rsc-chip"
          >
            {t(names[v])}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function RobotStyleCard() {
  const { t } = useI18n()
  const skin = useRoboSkin()
  const off = useSyncExternalStore(subAnim, animOffNow, () => false)
  const [pose, setPose] = useState<'cheer' | 'idle'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function set(next: RoboSkin) {
    saveRoboSkin(next)
    setPose('cheer')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPose('idle'), 900)
  }
  const randomOf = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

  return (
    <section id="robot-style" className="scroll-mt-20 rounded-md border p-5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex items-start gap-4">
        <div className="robo robo-preview" data-state={pose} aria-hidden>
          <span className="robo-3d">
            <RobotSvg />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{t('robo.st_title')}</h2>
          <p className="text-xs text-gray-500">{t('robo.st_desc')}</p>
          {off && <p className="mt-1 text-xs text-amber-700">{t('robo.st_off')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rsc-btn"
              onClick={() => set({ hat: randomOf(HATS), glasses: randomOf(GLASSES), neck: randomOf(NECKS), color: randomOf(COLORS) })}
            >
              <Shuffle size={14} /> {t('robo.st_random')}
            </button>
            <button type="button" className="rsc-btn" onClick={() => set(DEFAULT_SKIN)}>
              <RotateCcw size={14} /> {t('robo.st_reset')}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Chips label={t('robo.st_hat')} list={HATS} value={skin.hat} names={HAT_KEYS} onPick={(hat) => set({ ...skin, hat })} />
        <Chips label={t('robo.st_glasses')} list={GLASSES} value={skin.glasses} names={GL_KEYS} onPick={(glasses) => set({ ...skin, glasses })} />
        <Chips label={t('robo.st_neck')} list={NECKS} value={skin.neck} names={NECK_KEYS} onPick={(neck) => set({ ...skin, neck })} />
        <div role="radiogroup" aria-label={t('robo.st_color')}>
          <p className="mb-1.5 text-xs font-medium text-gray-500">{t('robo.st_color')}</p>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === skin.color}
                aria-label={t(COL_KEYS[c])}
                title={t(COL_KEYS[c])}
                onClick={() => set({ ...skin, color: c })}
                className="rsc-color"
                style={{ background: `radial-gradient(circle at 35% 35%, ${PALETTE[c][0]}, ${PALETTE[c][1]} 60%, ${PALETTE[c][3]})` }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
