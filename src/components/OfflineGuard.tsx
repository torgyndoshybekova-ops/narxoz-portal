'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import OfflineRobot from './OfflineRobot'
import OfflineDuo from './OfflineDuo'
import { individState } from '@/lib/robotSecrets'

// Следит за связью с порталом. Важно: проверяем не «есть ли интернет», а «отвечает ли наш сервер»,
// поэтому в офлайн-режиме по локальной сети (без интернета) портал продолжает работать.
const PING_MS = 20000

// какой экран показать: робот с проводом или «В ожидании сети» (робот и Индивид).
// Второй — только тем, кто уже нашёл Индивида; у них варианты идут по очереди.
function pickVariant(): 'robot' | 'duo' {
  try {
    if (individState() !== true) return 'robot'
    const next = localStorage.getItem('off-variant') === 'duo' ? 'robot' : 'duo'
    localStorage.setItem('off-variant', next)
    return next
  } catch {
    return 'robot'
  }
}

async function ping(): Promise<boolean> {
  try {
    const ctrl = new AbortController()
    const tm = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`/api/health?t=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal })
    clearTimeout(tm)
    return res.ok
  } catch {
    return false
  }
}

export default function OfflineGuard() {
  const { t } = useI18n()
  const [offline, setOffline] = useState(false)
  const [back, setBack] = useState(false)
  const [checking, setChecking] = useState(false)
  const [tries, setTries] = useState(0)
  const [variant, setVariant] = useState<'robot' | 'duo'>('robot')
  const offRef = useRef(false)
  const variantRef = useRef<'robot' | 'duo'>('robot')
  useEffect(() => {
    variantRef.current = variant
  }, [variant])

  const check = useCallback(async () => {
    const ok = typeof navigator !== 'undefined' && navigator.onLine === false ? false : await ping()
    if (!ok && !offRef.current) {
      offRef.current = true
      setVariant(pickVariant())
      setOffline(true)
    } else if (ok && offRef.current) {
      offRef.current = false
      setOffline(false)
      // робот втыкает вилку, радуется «Наконец-то починили!» и убегает — экран уезжает, под ним та же страница
      setBack(true)
      setTimeout(() => setBack(false), variantRef.current === 'duo' ? 3200 : 2850)
    }
    return ok
  }, [])

  useEffect(() => {
    // офлайн-страница для случая, когда портал открывают уже без связи
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})

    const goOff = () => {
      if (!offRef.current) setVariant(pickVariant())
      offRef.current = true
      setOffline(true)
    }
    const goOn = () => void check()
    window.addEventListener('offline', goOff)
    window.addEventListener('online', goOn)
    const iv = setInterval(() => {
      if (document.visibilityState === 'visible' || offRef.current) void check()
    }, PING_MS)
    if (navigator.onLine === false) goOff()
    return () => {
      window.removeEventListener('offline', goOff)
      window.removeEventListener('online', goOn)
      clearInterval(iv)
    }
  }, [check])

  // пока связи нет — пробуем каждые 5 секунд
  useEffect(() => {
    if (!offline) return
    const iv = setInterval(() => {
      setTries((n) => n + 1)
      void check()
    }, 5000)
    return () => clearInterval(iv)
  }, [offline, check])

  async function retry() {
    setChecking(true)
    await check()
    setTimeout(() => setChecking(false), 400)
  }

  if (!offline && !back) return null

  return (
    <div className={`offline-screen${back ? ' is-back' : ''} fixed inset-0 z-[120] flex flex-col items-center justify-center px-6 text-center`} role="alertdialog" aria-live="assertive" style={{ background: '#FAF9F7', color: '#1C1B1A', colorScheme: 'light' }}>
      {variant === 'duo' ? (
        <OfflineDuo back={back} />
      ) : (
        <div className="relative">
          {back && <span className="or-say">{t('off.fixed')}</span>}
          <OfflineRobot />
        </div>
      )}
      <div className="offline-texts flex flex-col items-center">
      <h2 className="mt-4 text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>{variant === 'duo' ? t('off.duo_title') : t('off.title')}</h2>
      <p className="mt-2 max-w-sm text-sm" style={{ color: '#6B6863' }}>{t('off.text')}</p>
      <button
        onClick={retry}
        disabled={checking}
        className="mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white shadow-sm disabled:opacity-70"
        style={{ background: '#C41230' }}
      >
        <RefreshCw size={16} className={checking ? 'animate-spin' : ''} /> {t('off.retry')}
      </button>
      <p className="mt-4 inline-flex items-center gap-2 text-xs" style={{ color: '#8C877F' }}>
        <span className="offline-dot h-2 w-2 rounded-full" style={{ background: '#C41230' }} />
        {t('off.auto')}{tries > 0 ? ` · ${t('off.tries', { n: tries })}` : ''}
      </p>
      </div>
    </div>
  )
}
