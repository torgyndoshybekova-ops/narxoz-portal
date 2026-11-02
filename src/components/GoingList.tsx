'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'

type Row = { user_id: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null }

// Список тех, кто нажал «Иду».
export default function GoingList({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const { t } = useI18n()
  const [rows, setRows] = useState<Row[] | null>(null)

  useEffect(() => {
    createClient().from('event_going').select('user_id, profiles(full_name)').eq('event_id', eventId).eq('waitlist', false)
      .order('created_at', { ascending: true })
      .then(({ data }) => setRows((data as unknown as Row[]) || []))
  }, [eventId])

  return (
    <div className="app-modal fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4" onClick={onClose}>
      <div
        className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[70vh] overflow-y-auto"
        style={{ background: 'var(--color-surface)', paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{t('ev.going_title', { count: rows ? ` · ${rows.length}` : '' })}</h3>
          <button type="button" onClick={onClose} aria-label={t('msg.47')} className="p-1 text-gray-500"><X size={18} /></button>
        </div>
        {rows === null && <p className="text-sm text-gray-400">{t('ev.35')}</p>}
        {rows?.length === 0 && <p className="text-sm text-gray-400">{t('ev.36')}</p>}
        <ul className="space-y-2">
          {rows?.map((r) => {
            const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
            const name = p?.full_name || t('msg.16')
            return (
              <li key={r.user_id} className="flex items-center gap-2.5 text-sm">
                <span className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium"
                  style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                  {name.slice(0, 1).toUpperCase()}
                </span>
                {name}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
