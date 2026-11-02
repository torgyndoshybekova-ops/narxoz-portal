import { useSyncExternalStore } from 'react'

// true в браузере, false при серверной отрисовке — без setState в эффекте и без расхождений гидратации
const noop = () => () => {}
export function useIsClient() {
  return useSyncExternalStore(noop, () => true, () => false)
}
