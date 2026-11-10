'use client'

import { useEffect, useState } from 'react'
import PortalBackground from './PortalBackground'
import CustomBackground from './CustomBackground'
import { applyAccent, bgTone, effectiveAccent, PRESET_ACCENT, type BackgroundType, type BgSettings } from '@/lib/background'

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
    // тон фона — чтобы заголовки прямо на фоне оставались читаемыми и в светлой теме (см. globals.css)
    const tone = bgTone(state.type, state.settings)
    if (tone) document.documentElement.dataset.bgTone = tone
    else delete document.documentElement.dataset.bgTone
  }, [state])

  // при выходе из аккаунта возвращаем исходные цвета портала
  useEffect(() => () => {
    applyAccent(null)
    delete document.documentElement.dataset.bgTone
  }, [])

  if (state.type === 'custom') return <CustomBackground settings={state.settings} />
  return <PortalBackground type={state.type} accent={PRESET_ACCENT[state.type]} />
}
