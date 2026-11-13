'use client'

// Новая сторис: фото с подписью или текст на цветном фоне; по желанию — от имени сообщества и с привязкой к мероприятию.
import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Type, Loader2, Send, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import { Modal } from '@/components/chat/ChatExtras'
import { STORY_BGS, reloadStories, type StoryBg } from '@/lib/stories'

const MAX = 8 * 1024 * 1024
export type StoryCommunity = { id: string; name: string; emoji: string }

export default function StoryComposer({ communities, onClose }: { communities: StoryCommunity[]; onClose: () => void }) {
  const { t } = useI18n()
  const [kind, setKind] = useState<'photo' | 'text'>('photo')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [caption, setCaption] = useState('')
  const [bg, setBg] = useState<StoryBg>('red')
  const [community, setCommunity] = useState('')
  const [eventId, setEventId] = useState('')
  const [events, setEvents] = useState<{ id: string; title: string }[]>([])
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // ближайшие мероприятия для привязки (вчера и дальше)
  useEffect(() => {
    let alive = true
    const since = new Date(Date.now() - 86400000).toISOString()
    void createClient().from('events').select('id, title').gte('starts_at', since).order('starts_at').limit(30).then(({ data }) => {
      if (alive) setEvents((data || []) as { id: string; title: string }[])
    })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (!file) return
    const u = URL.createObjectURL(file)
    const id = requestAnimationFrame(() => setPreview(u))
    return () => {
      cancelAnimationFrame(id)
      URL.revokeObjectURL(u)
    }
  }, [file])

  const ready = kind === 'photo' ? !!file : caption.trim().length > 0

  async function publish() {
    if (!ready || busy) return
    setBusy(true)
    try {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) throw new Error('auth')
      let media_path: string | null = null
      if (kind === 'photo' && file) {
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg'
        media_path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const up = await sb.storage.from('stories').upload(media_path, file, { contentType: file.type || 'image/jpeg' })
        if (up.error) throw up.error
      }
      const { error } = await sb.from('stories').insert({
        author_id: user.id, kind, media_path, caption: caption.trim() || null, bg: kind === 'text' ? bg : null,
        community_id: community || null, event_id: eventId || null,
      })
      if (error) {
        if (media_path) await sb.storage.from('stories').remove([media_path]).catch(() => {})
        throw error
      }
      notify(t('st.published'))
      reloadStories()
      onClose()
    } catch (e) {
      notifyError(dbMsg(e instanceof Error ? e.message : String(e), t))
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full rounded-xl border bg-transparent px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary sm:text-sm'

  return (
    <Modal
      title={t('st.new')}
      onClose={onClose}
      footer={
        <div className="border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
          <button type="button" onClick={() => void publish()} disabled={!ready || busy}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {t('st.publish')}
          </button>
        </div>
      }
    >
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-2">
          {(['photo', 'text'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-sm font-medium"
              style={kind === k ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)', background: 'var(--tint-red)' } : { borderColor: 'var(--color-border)' }}>
              {k === 'photo' ? <ImagePlus size={16} /> : <Type size={16} />} {t(k === 'photo' ? 'st.k_photo' : 'st.k_text')}
            </button>
          ))}
        </div>

        {kind === 'photo' ? (
          <div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/heic" className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                e.target.value = ''
                if (f && f.size > MAX) return notifyError(t('st.too_big'))
                setFile(f)
              }} />
            {file && preview ? (
              <div className="relative overflow-hidden rounded-xl border" style={{ borderColor: 'var(--color-border)' }}>
                <img src={preview} alt="" className="max-h-72 w-full object-contain" style={{ background: '#000' }} />
                <button type="button" onClick={() => { setFile(null); setPreview(null) }} className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white" aria-label="×"><X size={14} /></button>
              </div>
            ) : (
              <button type="button" onClick={() => fileRef.current?.click()} className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm opacity-80 hover:opacity-100" style={{ borderColor: 'var(--color-border)' }}>
                <ImagePlus size={26} /> {t('st.pick')}
              </button>
            )}
            <input value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 200))} placeholder={t('st.caption_ph')} className={`${field} mt-3`} style={{ borderColor: 'var(--color-border)' }} />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex aspect-[4/5] max-h-64 w-full items-center justify-center rounded-xl p-5" style={{ background: STORY_BGS[bg] }}>
              <textarea value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 200))} placeholder={t('st.text_ph')} rows={4} autoFocus
                className="w-full resize-none bg-transparent text-center font-display text-xl font-bold text-white outline-none placeholder:text-white/60" />
            </div>
            <div className="flex gap-2">
              {(Object.keys(STORY_BGS) as StoryBg[]).map((b) => (
                <button key={b} type="button" onClick={() => setBg(b)} aria-label={b} aria-pressed={bg === b}
                  className="h-8 w-8 rounded-full" style={{ background: STORY_BGS[b], boxShadow: bg === b ? '0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-primary)' : undefined }} />
              ))}
            </div>
          </div>
        )}

        {communities.length > 0 && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold opacity-70">{t('st.as')}</span>
            <select value={community} onChange={(e) => setCommunity(e.target.value)} className={field} style={{ borderColor: 'var(--color-border)' }}>
              <option value="">{t('st.as_me')}</option>
              {communities.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
            </select>
          </label>
        )}
        {events.length > 0 && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold opacity-70">{t('st.event')}</span>
            <select value={eventId} onChange={(e) => setEventId(e.target.value)} className={field} style={{ borderColor: 'var(--color-border)' }}>
              <option value="">{t('st.event_none')}</option>
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
          </label>
        )}
        <p className="text-xs opacity-60">{t('st.hint')}</p>
      </div>
    </Modal>
  )
}
