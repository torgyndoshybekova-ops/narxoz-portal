'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { X, Users, Pencil, LogOut, Trash2, UserPlus, Crown, UserMinus } from 'lucide-react'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'

type Member = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }
type Person = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }

export default function GroupInfoPanel({
  channelId,
  channelName,
  description,
  isCreator,
  currentUserId,
  creatorId,
  members,
  onClose,
}: {
  channelId: string
  channelName: string
  description: string | null
  isCreator: boolean
  currentUserId: string
  creatorId: string | null
  members: Member[]
  onClose: () => void
}) {
  const supabase = createClient()
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(channelName)
  const [text, setText] = useState(description || '')
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Person[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  async function save() {
    if (name.trim().length < 2) { setMsg('Название слишком короткое'); return }
    setSaving(true)
    const { error } = await supabase
      .from('channels')
      .update({ name: name.trim(), description: text.trim() || null })
      .eq('id', channelId)
    setSaving(false)
    if (error) { setMsg('Не удалось сохранить: ' + error.message); return }
    setEditing(false)
    setMsg(null)
    router.refresh()
  }

  async function search(v: string) {
    setQuery(v)
    if (v.trim().length < 1) { setFound([]); return }
    // добавлять можно только тех, кому разрешено писать (правила can_message)
    const { data } = await supabase
      .rpc('get_dm_contacts')
      .ilike('full_name', `%${v.trim()}%`)
      .limit(8)
    const ids = new Set(members.map((m) => m.id))
    setFound(((data as Person[]) || []).filter((p) => !ids.has(p.id)))
  }

  async function addMember(p: Person) {
    setMsg(null)
    const { error } = await supabase.from('channel_members').insert({ channel_id: channelId, user_id: p.id })
    if (error) { setMsg('Не удалось добавить: ' + error.message); return }
    setQuery(''); setFound([]); setAdding(false)
    router.refresh()
  }

  async function removeMember(m: Member) {
    if (!window.confirm(`Убрать ${m.full_name || m.email} из группы?`)) return
    const { error } = await supabase.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', m.id)
    if (error) { setMsg('Не удалось убрать: ' + error.message); return }
    router.refresh()
  }

  async function leave() {
    if (!window.confirm('Выйти из группы? Вы перестанете получать её сообщения.')) return
    const { error } = await supabase.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', currentUserId)
    if (error) { setMsg('Не удалось выйти: ' + error.message); return }
    router.push('/messages')
    router.refresh()
  }

  async function deleteGroup() {
    if (!window.confirm('Удалить группу для всех участников? Это нельзя отменить.')) return
    const { error } = await supabase.from('channels').delete().eq('id', channelId)
    if (error) { setMsg('Не удалось удалить: ' + error.message); return }
    router.push('/messages')
    router.refresh()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        className="relative w-full sm:w-96 h-full overflow-y-auto px-5 pt-5 space-y-6"
        style={{ background: 'var(--color-surface)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-between sticky top-0 py-1 z-10" style={{ background: 'var(--color-surface)' }}>
          <h2 className="font-display text-lg font-bold">Информация о группе</h2>
          <button onClick={onClose} className="p-2 -mr-2 text-gray-400 hover:text-gray-600" aria-label="Закрыть">
            <X size={22} />
          </button>
        </div>

        <div className="text-center space-y-2">
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mx-auto"
            style={{ background: 'rgba(196,18,48,0.08)', color: 'var(--color-primary)' }}
          >
            <Users size={32} />
          </div>
          {editing ? (
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${inputClass} text-center`} style={inputStyle} aria-label="Название группы" />
          ) : (
            <p className="font-display text-xl font-bold break-words">{channelName}</p>
          )}
          <p className="text-xs text-gray-500">
            {members.length} {members.length === 1 ? 'участник' : 'участников'}
          </p>
        </div>

        {msg && <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{msg}</p>}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Описание</h3>
            {isCreator && !editing && (
              <button onClick={() => setEditing(true)} className="p-1 text-gray-400 hover:text-gray-600" aria-label="Редактировать">
                <Pencil size={14} />
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={`${inputClass} resize-none`} style={inputStyle} />
              <div className="flex gap-2">
                <button onClick={save} disabled={saving} className={buttonClass} style={buttonStyle}>
                  {saving ? 'Сохранение...' : 'Сохранить'}
                </button>
                <button
                  onClick={() => { setText(description || ''); setName(channelName); setEditing(false); setMsg(null) }}
                  className="text-sm text-gray-500 px-3"
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-600 whitespace-pre-wrap break-words">{description || 'Описание не добавлено'}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Участники</h3>
            {isCreator && (
              <button onClick={() => setAdding((v) => !v)} className="flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                <UserPlus size={16} /> Добавить
              </button>
            )}
          </div>

          {adding && (
            <div className="space-y-1">
              <input value={query} onChange={(e) => search(e.target.value)} placeholder="Найти по имени" className={inputClass} style={inputStyle} autoFocus />
              {found.map((p) => (
                <button key={p.id} onClick={() => addMember(p)} className="w-full flex items-center gap-3 py-2 px-2 rounded-md hover:bg-black/5 text-left">
                  <Avatar name={p.full_name || p.email} role={p.role} avatarUrl={p.avatar_url} size={32} />
                  <span className="text-sm truncate">{p.full_name || p.email}</span>
                </button>
              ))}
              {query.trim() && found.length === 0 && <p className="text-xs text-gray-400 px-2">Никого не найдено</p>}
            </div>
          )}

          <div className="space-y-1">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <Avatar name={m.full_name || m.email} role={m.role} avatarUrl={m.avatar_url} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {m.full_name || m.email}
                    {m.id === currentUserId && <span className="text-gray-400 font-normal"> (вы)</span>}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{m.email}</p>
                </div>
                {m.id === creatorId && (
                  <span className="flex items-center gap-1 text-xs text-amber-600 shrink-0"><Crown size={12} /> создатель</span>
                )}
                {isCreator && m.id !== currentUserId && (
                  <button onClick={() => removeMember(m)} className="p-2 text-gray-400 hover:text-red-600 shrink-0" aria-label="Убрать из группы">
                    <UserMinus size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
          {!isCreator && (
            <button onClick={leave} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-medium border text-red-600" style={{ borderColor: 'var(--color-border)' }}>
              <LogOut size={16} /> Выйти из группы
            </button>
          )}
          {isCreator && (
            <>
              <button onClick={deleteGroup} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-medium border text-red-600" style={{ borderColor: 'var(--color-border)' }}>
                <Trash2 size={16} /> Удалить группу
              </button>
              <p className="text-xs text-gray-400 text-center">Создатель не может выйти из группы, но может её удалить.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
