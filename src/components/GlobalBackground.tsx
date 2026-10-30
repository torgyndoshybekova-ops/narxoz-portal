'use client'

import { useEffect, useState } from 'react'
import PortalBackground from './PortalBackground'
import CustomBackground from './CustomBackground'
import { applyAccent, effectiveAccent, PRESET_ACCENT, type BackgroundType, type BgSettings } from '@/lib/background'

export type BgState = { type: BackgroundType; settings: BgSettings }

// Единый фон всего портала. Выбор из профиля применяется сразу, без перезагрузки страницы.
export default function GlobalBackground({ initial }: { initial: BgState }) {
  const [state, setState] = useState<BgState>(initial)

  useEffect(() => {
    const onChange = (e: Event) => setState((e as CustomEvent<BgState>).detail)
    window.addEventListener('portal-bg-change', onChange)
    return () => window.removeEventListener('portal-bg-change', onChange)
  }, [])

  useEffect(() => {
    applyAccent(effectiveAccent(state.type, state.settings))
  }, [state])

  // при выходе из аккаунта возвращаем исходные цвета портала
  useEffect(() => () => applyAccent(null), [])

  if (state.type === 'custom') return <CustomBackground settings={state.settings} />
  return <PortalBackground type={state.type} accent={PRESET_ACCENT[state.type]} />
}
