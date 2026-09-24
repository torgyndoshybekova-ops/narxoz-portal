'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { X, Users, Pencil } from 'lucide-react'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'

type Member = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }

export default function GroupInfoPanel({
  channelId,
  channelName,
  description,
  isCreator,
  members,
  onClose,
}: {
  channelId: string
  channelName: string
  description: string | null
  isCreator: boolean
  members: Member[]
  onClose: () => void
}) {
  const supabase = createClient()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(description || '')
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    const { error } = await supabase.from('channels').update({ description: text.trim() || null }).eq('id', channelId)
    setSaving(false)
    if (error) {
      alert('Не удалось сохранить: ' + error.message)
      return
    }
    setEditing(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        className="relative w-full sm:w-96 h-full overflow-y-auto p-6 space-y-6"
        style={{ background: 'var(--color-surface)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Информация о группе</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Закрыть">
            <X size={20} />
          </button>
        </div>

        <div className="text-center space-y-2">
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mx-auto"
            style={{ background: 'rgba(196,18,48,0.08)', color: 'var(--color-primary)' }}
          >
            <Users size={32} />
          </div>
          <p className="font-display text-xl font-bold">{channelName}</p>
          <p className="text-xs text-gray-500">
            {members.length} {members.length === 1 ? 'участник' : 'участников'}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Описание</h3>
            {isCreator && !editing && (
              <button onClick={() => setEditing(true)} className="text-gray-400 hover:text-gray-600" aria-label="Редактировать описание">
                <Pencil size={14} />
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-2">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                className={`${inputClass} resize-none`}
                style={inputStyle}
              />
              <div className="flex gap-2">
                <button onClick={save} disabled={saving} className={buttonClass} style={buttonStyle}>
                  {saving ? 'Сохранение...' : 'Сохранить'}
                </button>
                <button
                  onClick={() => {
                    setText(description || '')
                    setEditing(false)
                  }}
                  className="text-sm text-gray-500 px-3"
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-600">{description || 'Описание не добавлено'}</p>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Участники</h3>
          <div className="space-y-1">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <Avatar name={m.full_name || m.email} role={m.role} avatarUrl={m.avatar_url} size={36} />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{m.full_name || m.email}</p>
                  <p className="text-xs text-gray-500 truncate">{m.email}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
