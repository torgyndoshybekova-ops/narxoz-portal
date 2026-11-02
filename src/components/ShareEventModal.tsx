'use client'

import { useEffect, useState } from 'react'
import { X, Users, User } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { eventToken } from '@/lib/events'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

type Ch = { id: string; name: string }
type Person = { id: string; full_name: string | null; email: string | null }

export default function ShareEventModal({ eventId, userId, onClose }: { eventId: string; userId: string; onClose: () => void }) {
  const { t } = useI18n()
  const [channels, setChannels] = useState<Ch[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.from('channel_members').select('channels(id, name)').eq('user_id', userId).then(({ data }) => {
      const list = (data || []).flatMap((r) => {
        const c = r.channels as unknown as Ch | Ch[] | null
        return Array.isArray(c) ? c : c ? [c] : []
      })
      setChannels(list)
    })
  }, [userId])

  useEffect(() => {
    const supabase = createClient()
    const term = q.trim()
    const h = setTimeout(() => {
      // только те, кому текущий пользователь вообще может написать (правила can_message)
      let query = supabase.rpc('get_dm_contacts').neq('id', userId).order('full_name').limit(8)
      if (term.length >= 1) query = query.ilike('full_name', `%${term}%`)
      query.then(({ data }) => setPeople((data as Person[]) || []))
    }, term ? 250 : 0)
    return () => clearTimeout(h)
  }, [q, userId])

  async function toChannel(c: Ch) {
    const supabase = createClient()
    const { error } = await supabase.from('messages').insert({ channel_id: c.id, sender_id: userId, content: eventToken(eventId) })
    setStatus(error ? t('msg.17') + dbMsg(error.message, t) : t('msg.91', { name: c.name }))
  }
  async function toPerson(p: Person) {
    const supabase = createClient()
    const { error } = await supabase.from('direct_messages').insert({ sender_id: userId, recipient_id: p.id, content: eventToken(eventId) })
    setStatus(error ? t('msg.17') + dbMsg(error.message, t) : t('msg.sent_to', { name: p.full_name || p.email || '' }))
  }

  const row = 'w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm rounded-md hover:bg-black/5'
  return (
    <div className="app-modal fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-md max-h-[80vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-3"
        style={{ background: 'var(--color-surface)', color: 'var(--color-ink)' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="font-medium">{t('msg.92')}</h3>
          <button type="button" onClick={onClose} aria-label={t('msg.47')}><X size={18} /></button>
        </div>
        {status && <p className="text-sm text-green-700 bg-green-50 rounded-md px-3 py-2">{status}</p>}
        <div>
          <p className="text-xs text-gray-500 mb-1">{t('msg.93')}</p>
          {channels.length === 0 && <p className="text-sm text-gray-400 px-3 py-2">{t('msg.94')}</p>}
          {channels.map((c) => (
            <button key={c.id} type="button" className={row} onClick={() => toChannel(c)}><Users size={16} /> {c.name}</button>
          ))}
        </div>
        <div>
          <p className="text-xs text-gray-500 mb-1">{t('msg.95')}</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('msg.96')}
            className="w-full rounded-md border px-3 py-2 text-sm bg-transparent" style={{ borderColor: 'var(--color-border)' }} />
          {people.map((p) => (
            <button key={p.id} type="button" className={row} onClick={() => toPerson(p)}><User size={16} /> {p.full_name || p.email}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
