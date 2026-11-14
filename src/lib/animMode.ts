// Сколько движения в портале: все анимации, спокойный режим или выключено (выбор кнопки, хранится в браузере)
export type AnimMode = 'on' | 'calm' | 'off'

export function readAnimMode(): AnimMode {
  try {
    const v = localStorage.getItem('portal-anim')
    return v === 'off' || v === 'calm' ? v : 'on'
  } catch {
    return 'on'
  }
}

// Ставит режим на <html>. Выключение красивое: 0,6 с декор гаснет, затем всё замирает в конечном состоянии;
// включение — декор плавно проявляется (через состояние «waking»)
export function applyAnimMode(next: AnimMode, prev: AnimMode) {
  const html = document.documentElement
  if (next === 'off') {
    html.dataset.anim = 'leaving'
    setTimeout(() => {
      if (readAnimMode() === 'off') html.dataset.anim = 'off'
    }, 600)
    return
  }
  html.dataset.anim = prev === 'off' ? 'waking' : next
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (readAnimMode() !== next) return
      if (next === 'calm') html.dataset.anim = 'calm'
      else delete html.dataset.anim
    }),
  )
}
