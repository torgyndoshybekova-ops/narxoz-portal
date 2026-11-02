'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

// Вложения чатов лежат в закрытом бакете: по сохранённой ссылке получаем временную подписанную.
// Старые сообщения хранят «публичный» адрес — путь к файлу извлекаем из него.
const cache = new Map<string, { url: string; exp: number }>()
const TTL = 3600

export function chatPath(url: string) {
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/chat-attachments\/([^?#]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

export default function SignedFile({ url, children }: { url: string; children: (src: string) => React.ReactNode }) {
  const path = chatPath(url)
  const [src, setSrc] = useState<string | null>(() => {
    if (!path) return url
    const hit = cache.get(path)
    return hit && hit.exp > Date.now() ? hit.url : null
  })

  useEffect(() => {
    if (!path || src) return
    let alive = true
    createClient().storage.from('chat-attachments').createSignedUrl(path, TTL).then(({ data }) => {
      if (!alive || !data) return
      cache.set(path, { url: data.signedUrl, exp: Date.now() + (TTL - 60) * 1000 })
      setSrc(data.signedUrl)
    })
    return () => { alive = false }
  }, [path, src])

  if (!src) return <div className="mb-2 h-10 w-40 animate-pulse rounded-lg bg-black/10" />
  return <>{children(src)}</>
}
