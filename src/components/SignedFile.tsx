'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { safeHttpUrl } from '@/lib/safePath'

// Вложения чатов лежат в закрытом бакете: по сохранённой ссылке получаем временную подписанную.
// Старые сообщения хранят «публичный» адрес — путь к файлу извлекаем из него.
const cache = new Map<string, { url: string; exp: number }>()
const SUPA = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').host } catch { return '' } })()
const fromOurStorage = (url: string) => { try { return !!SUPA && new URL(url).host === SUPA } catch { return false } }
const TTL = 3600

export function chatPath(url: string) {
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/chat-attachments\/([^?#]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

// download — имя файла: ссылка отдаёт файл на скачивание, а не открывает его в браузере
export default function SignedFile({ url, download, children }: { url: string; download?: string; children: (src: string) => React.ReactNode }) {
  const path = chatPath(url)
  const key = path ? `${path}|${download ?? ''}` : ''
  const [src, setSrc] = useState<string | null>(() => {
    // не из нашего хранилища — не показываем как вложение (это могла быть подставленная внешняя ссылка)
    if (!path) return fromOurStorage(url) ? safeHttpUrl(url) : null
    const hit = cache.get(key)
    return hit && hit.exp > Date.now() ? hit.url : null
  })

  useEffect(() => {
    if (!path || src) return
    let alive = true
    createClient().storage.from('chat-attachments').createSignedUrl(path, TTL, download ? { download } : undefined).then(({ data }) => {
      if (!alive || !data) return
      cache.set(key, { url: data.signedUrl, exp: Date.now() + (TTL - 60) * 1000 })
      setSrc(data.signedUrl)
    })
    return () => { alive = false }
  }, [path, key, download, src])

  if (!path && !src) return null
  if (!src) return <div className="mb-2 h-10 w-40 animate-pulse rounded-lg bg-black/10" />
  return <>{children(src)}</>
}
