'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { X, Users, Pencil, LogOut, Trash2, UserPlus, Crown, UserMinus, ShieldCheck, Shield } from 'lucide-react'
import Avatar from '@/components/Avatar'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

type Member = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }
type Person = { id: string; full_name: string | null; email: string; role: string; avatar_url: string | null }

export default function GroupInfoPanel({
  channelId,
  channelName,
  description,
  isCreator,
  admins = [],
  canManage = false,
  currentUserId,
  creatorId,
  members,
  onClose,
}: {
  channelId: string
  channelName: string
  description: string | null
  isCreator: boolean
  admins?: string[]
  canManage?: boolean
  currentUserId: string
  creatorId: string | null
  members: Member[]
  onClose: () => void
}) {
  const { t } = useI18n()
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
    if (name.trim().length < 2) { setMsg(t('msg.40')); return }
    setSaving(true)
    const { error } = await supabase
      .from('channels')
      .update({ name: name.trim(), description: text.trim() || null })
      .eq('id', channelId)
    setSaving(false)
    if (error) { setMsg(t('grades.94') + dbMsg(error.message, t)); return }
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
    if (error) { setMsg(t('msg.41') + dbMsg(error.message, t)); return }
    setQuery(''); setFound([]); setAdding(false)
    router.refresh()
  }

  async function removeMember(m: Member) {
    if (!window.confirm(t('msg.remove_confirm', { name: m.full_name || m.email }))) return
    const { error } = await supabase.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', m.id)
    if (error) { setMsg(t('msg.42') + dbMsg(error.message, t)); return }
    router.refresh()
  }

  // назначить или снять админа — только создатель (база проверяет)
  async function toggleAdmin(m: Member, on: boolean) {
    setMsg(null)
    const { data, error } = await supabase.from('channel_members').update({ is_admin: on }).eq('channel_id', channelId).eq('user_id', m.id).select('user_id')
    if (error || !data?.length) { setMsg(t('grades.94') + (error ? dbMsg(error.message, t) : t('dberr.no_rights'))); return }
    router.refresh()
  }

  async function leave() {
    if (!window.confirm(t('msg.43'))) return
    const { error } = await supabase.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', currentUserId)
    if (error) { setMsg(t('msg.44') + dbMsg(error.message, t)); return }
    router.push('/messages')
    router.refresh()
  }

  async function deleteGroup() {
    if (!window.confirm(t('msg.45'))) return
    const { error } = await supabase.from('channels').delete().eq('id', channelId)
    if (error) { setMsg(t('msg.19') + dbMsg(error.message, t)); return }
    router.push('/messages')
    router.refresh()
  }

  return (
    <div className="app-modal fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        className="relative w-full sm:w-96 h-full overflow-y-auto px-5 pt-5 space-y-6"
        style={{ background: 'var(--color-surface)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-between sticky top-0 py-1 z-10" style={{ background: 'var(--color-surface)' }}>
          <h2 className="font-display text-lg font-bold">{t('msg.46')}</h2>
          <button onClick={onClose} className="p-2 -mr-2 text-gray-400 hover:text-gray-600" aria-label={t('msg.47')}>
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
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${inputClass} text-center`} style={inputStyle} aria-label={t('msg.48')} />
          ) : (
            <p className="font-display text-xl font-bold break-words">{channelName}</p>
          )}
          <p className="text-xs text-gray-500">
            {members.length} {members.length === 1 ? t('msg.21') : t('msg.22')}
          </p>
        </div>

        {msg && <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{msg}</p>}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('msg.49')}</h3>
            {canManage && !editing && (
              <button onClick={() => setEditing(true)} className="p-1 text-gray-400 hover:text-gray-600" aria-label={t('msg.50')}>
                <Pencil size={14} />
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={`${inputClass} resize-none`} style={inputStyle} />
              <div className="flex gap-2">
                <button onClick={save} disabled={saving} className={buttonClass} style={buttonStyle}>
                  {saving ? t('msg.51') : t('msg.52')}
                </button>
                <button
                  onClick={() => { setText(description || ''); setName(channelName); setEditing(false); setMsg(null) }}
                  className="text-sm text-gray-500 px-3"
                >
                  {t('msg.53')}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-600 whitespace-pre-wrap break-words">{description || t('msg.54')}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('msg.55')}</h3>
            {canManage && (
              <button onClick={() => setAdding((v) => !v)} className="flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                <UserPlus size={16} /> {t('msg.56')}
              </button>
            )}
          </div>

          {adding && (
            <div className="space-y-1">
              <input value={query} onChange={(e) => search(e.target.value)} placeholder={t('msg.57')} className={inputClass} style={inputStyle} autoFocus />
              {found.map((p) => (
                <button key={p.id} onClick={() => addMember(p)} className="w-full flex items-center gap-3 py-2 px-2 rounded-md hover:bg-black/5 text-left">
                  <Avatar name={p.full_name || p.email} role={p.role} avatarUrl={p.avatar_url} size={32} userId={p.id} />
                  <span className="text-sm truncate">{p.full_name || p.email}</span>
                </button>
              ))}
              {query.trim() && found.length === 0 && <p className="text-xs text-gray-400 px-2">{t('msg.58')}</p>}
            </div>
          )}

          {canManage && <p className="text-xs text-gray-500">{t('grp.admins_hint')}</p>}
          <div className="space-y-1">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <a href={`/u/${m.id}`} className="shrink-0"><Avatar name={m.full_name || m.email} role={m.role} avatarUrl={m.avatar_url} size={36} userId={m.id} /></a>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {m.full_name || m.email}
                    {m.id === currentUserId && <span className="text-gray-400 font-normal"> {t('msg.59')}</span>}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{m.email}</p>
                </div>
                {m.id === creatorId && (
                  <span className="flex items-center gap-1 text-xs text-amber-600 shrink-0"><Crown size={12} /> {t('msg.60')}</span>
                )}
                {m.id !== creatorId && admins.includes(m.id) && (
                  <span className="flex items-center gap-1 text-xs shrink-0" style={{ color: 'var(--color-primary)' }}><ShieldCheck size={12} /> {t('grp.admin')}</span>
                )}
                {isCreator && m.id !== creatorId && (
                  <button
                    onClick={() => toggleAdmin(m, !admins.includes(m.id))}
                    className="p-2 text-gray-400 hover:text-[var(--color-primary)] shrink-0"
                    title={admins.includes(m.id) ? t('grp.unmake_admin') : t('grp.make_admin')}
                    aria-label={admins.includes(m.id) ? t('grp.unmake_admin') : t('grp.make_admin')}
                  >
                    {admins.includes(m.id) ? <ShieldCheck size={16} /> : <Shield size={16} />}
                  </button>
                )}
                {m.id !== currentUserId && m.id !== creatorId && (isCreator || (canManage && !admins.includes(m.id))) && (
                  <button onClick={() => removeMember(m)} className="p-2 text-gray-400 hover:text-red-600 shrink-0" aria-label={t('msg.61')}>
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
              <LogOut size={16} /> {t('msg.62')}
            </button>
          )}
          {isCreator && (
            <>
              <button onClick={deleteGroup} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-medium border text-red-600" style={{ borderColor: 'var(--color-border)' }}>
                <Trash2 size={16} /> {t('msg.63')}
              </button>
              <p className="text-xs text-gray-400 text-center">{t('msg.64')}</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
