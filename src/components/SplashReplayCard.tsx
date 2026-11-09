'use client'

import { useSyncExternalStore } from 'react'
import { Play, Volume2, VolumeX } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { playSplash } from '@/components/SplashIntro'
import { setSoundOn, soundOn } from '@/lib/splashSound'

// подписка на переключатель звука (localStorage), чтобы сервер и браузер не спорили при гидрации
const subscribe = (cb: () => void) => {
  window.addEventListener('nx-splash-sound', cb)
  return () => window.removeEventListener('nx-splash-sound', cb)
}

// Профиль: пересмотреть заставку NC (каждый раз случайный «характер»)
export default function SplashReplayCard() {
  const { t } = useI18n()
  const sound = useSyncExternalStore(subscribe, soundOn, () => true)
  function toggleSound() {
    setSoundOn(!sound)
    window.dispatchEvent(new Event('nx-splash-sound'))
  }
  function play() {
    const off = document.documentElement.dataset.anim === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (off) return notify(t('splash.anim_off'), 'err')
    playSplash({ kind: 'full' })
  }
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-md border p-5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white" style={{ background: 'var(--color-primary)' }}>
        <span className="font-display text-xs font-black tracking-tight">NC</span>
      </div>
      <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
        <h2 className="text-sm font-medium">{t('splash.title')}</h2>
        <p className="text-xs text-gray-500">{t('splash.replay_hint')}</p>
      </div>
      {/* на телефоне — отдельной строкой под текстом, иначе текст сжимается в столбик по слову */}
      <div className="flex w-full gap-2 sm:w-auto">
      <button
        type="button"
        onClick={toggleSound}
        aria-pressed={sound}
        aria-label={sound ? t('splash.sound_off') : t('splash.sound_on')}
        title={sound ? t('splash.sound_off') : t('splash.sound_on')}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border"
        style={{ borderColor: 'var(--color-border)', color: sound ? 'var(--color-primary)' : 'var(--color-muted, #888)' }}
      >
        {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
      <button
        type="button"
        onClick={play}
        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-white sm:flex-none"
        style={{ background: 'var(--color-primary)' }}
      >
        <Play size={15} /> {t('splash.replay')}
      </button>
      </div>
    </section>
  )
}
