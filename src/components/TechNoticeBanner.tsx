'use client'

// Баннер «Известная проблема» сверху страницы у всех: техник опубликовал — все видят сразу (Realtime).
// Скрытый крестиком баннер не показываем снова в этом браузере (localStorage), пока не появится новый.
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { fmtAlmatyHM } from '@/lib/health'
import { NOTICE_TONE, type TechNotice } from '@/lib/tech'

const KEY = 'nx-tech-notice-hidden'

function readHidden(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]') as string[]
  } catch {
    return []
  }
}

export default function TechNoticeBanner() {
  const { t } = useI18n()
  const [list, setList] = useState<TechNotice[]>([])
  const [hidden, setHidden] = useState<string[]>([])

  useEffect(() => {
    const sb = createClient()
    let alive = true
    const load = async () => {
      const { data } = await sb.from('tech_notices').select('id, title, body, area, severity, until_at, active, created_at, resolved_at')
        .eq('active', true).order('created_at', { ascending: false }).limit(3)
      if (alive) setList((data || []) as TechNotice[])
    }
    const id = requestAnimationFrame(() => {
      setHidden(readHidden())
      void load()
    })
    const ch = sb.channel(`tech-notices-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tech_notices' }, () => void load())
      .subscribe()
    return () => {
      alive = false
      cancelAnimationFrame(id)
      void sb.removeChannel(ch)
    }
  }, [])

  const shown = list.filter((n) => !hidden.includes(n.id))
  if (!shown.length) return null

  function hide(id: string) {
    const next = [...hidden.filter((x) => list.some((n) => n.id === x)), id] // старые id не копим
    setHidden(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
  }

  return (
    <div className="no-print space-y-1.5 px-3 pt-3 sm:px-6">
      {shown.map((n) => {
        const tone = NOTICE_TONE[n.severity]
        return (
          <div key={n.id} role="status" className="flex items-start gap-2 rounded-xl border px-3 py-2 text-sm" style={{ background: tone.bg, borderColor: tone.border, color: tone.fg }}>
            <span className="shrink-0">{tone.emoji}</span>
            <p className="min-w-0 flex-1">
              <b>{n.title}</b>
              {n.area ? ` · ${n.area}` : ''}
              {n.until_at ? ` · ${t('tc.n_until_short', { t: fmtAlmatyHM(n.until_at) })}` : ''}
              {n.body && <span className="block text-xs opacity-80">{n.body}</span>}
            </p>
            <button type="button" onClick={() => hide(n.id)} className="shrink-0 rounded-full p-0.5 opacity-60 hover:opacity-100" aria-label={t('tc.n_hide')} title={t('tc.n_hide')}>
              <X size={15} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
