// Всплывающее сообщение из браузерного кода (то же, что после серверных действий).
// Показывает ActionToast, который есть на каждой странице портала.
export type NotifyKind = 'ok' | 'err'

export function notify(text: string, kind: NotifyKind = 'ok') {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('narxoz:toast', { detail: { text, kind } }))
}

export const notifyError = (text: string) => notify(text, 'err')
