'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Avatar from '@/components/Avatar'
import { ArrowLeft, Users, Check } from 'lucide-react'
import { inputClass, inputStyle, buttonClass, buttonStyle, cardStyle } from '@/components/adminStyles'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

type Contact = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }

export default function NewGroupForm({ currentUserId, contacts }: { currentUserId: string; contacts: Contact[] }) {
  const { t } = useI18n()
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || selected.size === 0) return
    setLoading(true)
    setError(null)

    const { data: channel, error: channelError } = await supabase
      .from('channels')
      .insert({ name: name.trim(), description: description.trim() || null, type: 'custom', created_by: currentUserId })
      .select()
      .single()

    if (channelError || !channel) {
      setError(t('msg.79') + dbMsg(channelError?.message, t))
      setLoading(false)
      return
    }

    const members = [currentUserId, ...Array.from(selected)].map((user_id) => ({
      channel_id: channel.id,
      user_id,
    }))

    const { error: membersError } = await supabase.from('channel_members').insert(members)

    if (membersError) {
      setError(t('msg.80') + dbMsg(membersError.message, t))
      setLoading(false)
      return
    }

    router.push(`/messages/${channel.id}`)
  }

  return (
    <div className="p-5 sm:p-8 max-w-xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/messages" className="p-1 text-gray-400" aria-label={t('msg.20')}>
          <ArrowLeft size={20} />
        </Link>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Users size={22} style={{ color: 'var(--color-primary)' }} />
          {t('msg.81')}
        </h1>
      </div>

      <form onSubmit={createGroup} className="space-y-4">
        <div className="space-y-1">
          <label className="block text-sm font-medium">{t('msg.48')}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('msg.82')}
            required
            className={inputClass}
            style={inputStyle}
          />
        </div>

        <div className="space-y-1">
          <label className="block text-sm font-medium">{t('msg.83')}</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('msg.84')}
            rows={3}
            className={`${inputClass} resize-none`}
            style={inputStyle}
          />
        </div>

        <div className="space-y-1">
          <label className="block text-sm font-medium">{t('msg.85', { size: selected.size })}</label>
          <div className="rounded-md border overflow-hidden max-h-96 overflow-y-auto" style={cardStyle}>
            {contacts.map((c) => {
              const isSelected = selected.has(c.id)
              return (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => toggle(c.id)}
                  className="w-full flex items-center gap-3 px-4 py-3 border-b last:border-0 text-left transition-colors"
                  style={{
                    borderColor: 'var(--color-border)',
                    background: isSelected ? 'rgba(196,18,48,0.06)' : 'transparent',
                  }}
                >
                  <Avatar name={c.full_name || c.email} role={c.role} avatarUrl={c.avatar_url} size={36} userId={c.id} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{c.full_name || c.email}</p>
                    <p className="text-xs text-gray-500 truncate">{c.email}</p>
                  </div>
                  <div
                    className="w-5 h-5 rounded-full border flex items-center justify-center shrink-0"
                    style={{
                      borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
                      background: isSelected ? 'var(--color-primary)' : 'transparent',
                    }}
                  >
                    {isSelected && <Check size={13} color="#fff" />}
                  </div>
                </button>
              )
            })}
            {contacts.length === 0 && (
              <p className="px-4 py-6 text-center text-gray-400 text-sm">
                {t('msg.86')}
              </p>
            )}
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          className={`${buttonClass} w-full sm:w-auto`}
          style={buttonStyle}
          disabled={loading || !name.trim() || selected.size === 0}
        >
          {loading ? t('msg.87') : t('msg.88')}
        </button>
      </form>
    </div>
  )
}
