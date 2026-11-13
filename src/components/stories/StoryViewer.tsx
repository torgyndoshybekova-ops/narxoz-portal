'use client'

// Просмотр сторис на весь экран: полоски прогресса, автопереход через 6 секунд,
// нажатие слева — назад, справа — дальше, удержание — пауза. Реакции; автор видит, кто посмотрел.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { X, Eye, Trash2, CalendarDays, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import Avatar from '@/components/Avatar'
import { STORY_BGS, STORY_EMOJI, markStorySeen, reloadStories, type StoryBg } from '@/lib/stories'

const DURATION = 6000
type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

type Story = {
  id: string; author_id: string; kind: 'photo' | 'text'; media_path: string | null; caption: string | null; bg: StoryBg | null
  created_at: string; event_id: string | null
  author: { full_name: string | null; avatar_url: string | null; role: string } | null
  community: { name: string; emoji: string } | null
  event: { title: string } | null
  url?: string | null
}
// первая непросмотренная сторис автора (свои не в счёт); всё просмотрено — с начала
function firstUnseen(g: Story[], uid: string | null, seen: Set<string>) {
  const i = g.findIndex((x) => x.author_id !== uid && !seen.has(x.id))
  return i < 0 ? 0 : i
}

type Viewer = { viewer_id: string; viewed_at: string; name: string; avatar: string | null; emoji: string | null }

export default function StoryViewer({ authors, start, onClose }: { authors: string[]; start: string; onClose: () => void }) {
  const { t } = useI18n()
  const sb = useMemo(() => createClient(), [])
  const [me, setMe] = useState<string | null>(null)
  const [myRole, setMyRole] = useState('')
  const [groups, setGroups] = useState<Story[][] | null>(null)
  const [ai, setAi] = useState(0)
  const [si, setSi] = useState(0)
  const [progress, setProgress] = useState(0)
  const [paused, setPaused] = useState(false)
  const [mine, setMine] = useState<Record<string, string>>({}) // мои реакции: story_id → emoji
  const [burst, setBurst] = useState<string | null>(null)
  const [viewers, setViewers] = useState<Viewer[] | null>(null)
  const elapsed = useRef(0)
  // что я уже смотрел — чтобы открывать автора с первой непросмотренной сторис (как в Instagram)
  const seenIds = useRef(new Set<string>())
  // «сейчас» для подписи «N мин назад» (вне рендера — правило чистоты React)
  const [now] = useState(() => Date.now())

  // загрузка сторис выбранных авторов
  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return onClose()
      const [{ data: prof }, { data }] = await Promise.all([
        sb.from('profiles').select('role').eq('id', user.id).single(),
        sb.from('stories')
          .select('id, author_id, kind, media_path, caption, bg, created_at, event_id, profiles!stories_author_id_fkey(full_name, avatar_url, role), communities(name, emoji), events(title)')
          .in('author_id', authors).gt('expires_at', new Date().toISOString()).order('created_at'),
      ])
      type Raw = Omit<Story, 'author' | 'community' | 'event'> & { profiles: One<Story['author']>; communities: One<Story['community']>; events: One<Story['event']> }
      const rows = ((data || []) as unknown as Raw[]).map(({ profiles, communities, events, ...s }) => ({ ...s, author: one(profiles), community: one(communities), event: one(events) }))
      const paths = rows.map((r) => r.media_path).filter((p): p is string => !!p)
      const { data: signed } = paths.length ? await sb.storage.from('stories').createSignedUrls(paths, 3600) : { data: [] }
      const urlOf = new Map((signed || []).map((x) => [x.path, x.signedUrl]))
      const byAuthor = authors.map((a) => rows.filter((r) => r.author_id === a).map((r) => ({ ...r, url: r.media_path ? urlOf.get(r.media_path) ?? null : null }))).filter((g) => g.length)
      const ids = rows.map((r) => r.id)
      const [{ data: rs }, { data: vs }] = ids.length
        ? await Promise.all([
            sb.from('story_reactions').select('story_id, emoji').eq('user_id', user.id).in('story_id', ids),
            sb.from('story_views').select('story_id').eq('viewer_id', user.id).in('story_id', ids),
          ])
        : [{ data: [] }, { data: [] }]
      if (!alive) return
      if (!byAuthor.length) return onClose()
      setMe(user.id)
      setMyRole((prof?.role as string) || '')
      setMine(Object.fromEntries((rs || []).map((r) => [r.story_id as string, r.emoji as string])))
      seenIds.current = new Set((vs || []).map((v) => v.story_id as string))
      setGroups(byAuthor)
      const startAi = Math.max(0, byAuthor.findIndex((g) => g[0].author_id === start))
      setAi(startAi)
      setSi(firstUnseen(byAuthor[startAi], user.id, seenIds.current))
    })()
    return () => {
      alive = false
    }
  }, [sb, authors, start, onClose])

  const group = groups?.[ai]
  const story = group?.[si]
  const isMine = !!story && story.author_id === me

  const next = useCallback(() => {
    if (!groups) return
    elapsed.current = 0
    setProgress(0)
    setViewers(null)
    if (si + 1 < groups[ai].length) setSi(si + 1)
    else if (ai + 1 < groups.length) { setAi(ai + 1); setSi(firstUnseen(groups[ai + 1], me, seenIds.current)) }
    else onClose()
  }, [groups, ai, si, onClose, me])
  const prev = useCallback(() => {
    if (!groups) return
    elapsed.current = 0
    setProgress(0)
    setViewers(null)
    if (si > 0) setSi(si - 1)
    else if (ai > 0) { setAi(ai - 1); setSi(groups[ai - 1].length - 1) }
  }, [groups, ai, si])

  // отметка «посмотрел» (свои не считаем)
  useEffect(() => {
    if (!story || !me || story.author_id === me) return
    seenIds.current.add(story.id)
    markStorySeen(story.id)
    void sb.from('story_views').upsert({ story_id: story.id, viewer_id: me }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true })
      .then(({ error }) => {
        // не записалось — перечитываем, чтобы кольцо честно показывало «не просмотрено»
        if (error) { console.warn('[stories] просмотр не сохранён:', error.message); reloadStories() }
      })
  }, [story, me, sb])

  // таймер автоперехода (на паузе, пока держат палец или открыт список просмотров)
  useEffect(() => {
    if (!story || paused || viewers) return
    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      elapsed.current += now - last
      last = now
      const p = Math.min(1, elapsed.current / DURATION)
      setProgress(p)
      if (p >= 1) return next()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [story, paused, viewers, next])

  // клавиатура: ← → Esc
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [next, prev, onClose])

  async function react(emoji: string) {
    if (!story || !me) return
    setMine((m) => ({ ...m, [story.id]: emoji }))
    setBurst(emoji)
    setTimeout(() => setBurst(null), 900)
    const { error } = await sb.from('story_reactions').upsert({ story_id: story.id, user_id: me, emoji }, { onConflict: 'story_id,user_id' })
    if (error) notifyError(dbMsg(error.message, t))
  }

  async function openViewers() {
    if (!story) return
    setViewers([])
    const [{ data: vs }, { data: rs }] = await Promise.all([
      sb.from('story_views').select('viewer_id, viewed_at, profiles!story_views_viewer_id_fkey(full_name, avatar_url)').eq('story_id', story.id).order('viewed_at', { ascending: false }),
      sb.from('story_reactions').select('user_id, emoji').eq('story_id', story.id),
    ])
    const emo = new Map((rs || []).map((r) => [r.user_id as string, r.emoji as string]))
    type RawV = { viewer_id: string; viewed_at: string; profiles: One<{ full_name: string | null; avatar_url: string | null }> }
    setViewers(((vs || []) as unknown as RawV[]).map((v) => ({
      viewer_id: v.viewer_id, viewed_at: v.viewed_at, name: one(v.profiles)?.full_name || '—', avatar: one(v.profiles)?.avatar_url ?? null, emoji: emo.get(v.viewer_id) ?? null,
    })))
  }

  async function remove() {
    if (!story || !confirm(t('st.del_q'))) return
    const { error } = await sb.from('stories').delete().eq('id', story.id)
    if (error) return notifyError(dbMsg(error.message, t))
    if (story.media_path) void sb.storage.from('stories').remove([story.media_path])
    reloadStories()
    onClose()
  }

  const ago = (iso: string) => {
    const m = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000))
    return m < 60 ? t('st.min_ago', { n: m }) : t('st.h_ago', { n: Math.floor(m / 60) })
  }
  const canDelete = isMine || ['admin', 'educator', 'smm'].includes(myRole)

  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/95" role="dialog" aria-modal="true" aria-label={t('st.title')}>
      {!story ? (
        <Loader2 size={28} className="animate-spin text-white/70" />
      ) : (
        <div className="relative h-full w-full max-w-[440px] select-none overflow-hidden sm:h-[92dvh] sm:rounded-2xl" style={story.kind === 'text' ? { background: STORY_BGS[story.bg ?? 'red'] } : { background: '#000' }}>
          {/* полоски прогресса */}
          <div className="absolute inset-x-0 top-0 z-20 flex gap-1 p-2">
            {group!.map((s, i) => (
              <span key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                <span className="block h-full bg-white" style={{ width: `${i < si ? 100 : i === si ? progress * 100 : 0}%` }} />
              </span>
            ))}
          </div>
          {/* шапка */}
          <div className="absolute inset-x-0 top-3 z-20 flex items-center gap-2 px-3 pt-2 text-white">
            <Avatar name={story.author?.full_name || '?'} role={story.author?.role} avatarUrl={story.author?.avatar_url} size={34} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold drop-shadow">{story.community ? `${story.community.emoji} ${story.community.name}` : story.author?.full_name}</p>
              <p className="text-[11px] opacity-80 drop-shadow">{story.community ? `${story.author?.full_name} · ` : ''}{ago(story.created_at)}</p>
            </div>
            {canDelete && (
              <button type="button" onClick={remove} className="rounded-full p-2 hover:bg-white/15" aria-label={t('st.delete')} title={t('st.delete')}><Trash2 size={18} /></button>
            )}
            <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-white/15" aria-label={t('common.close')}><X size={22} /></button>
          </div>

          {/* содержимое */}
          <div className="absolute inset-0 flex items-center justify-center">
            {story.kind === 'photo' && story.url ? (
              <img src={story.url} alt={story.caption || t('st.title')} className="max-h-full max-w-full object-contain" draggable={false} />
            ) : (
              <p className="px-8 text-center font-display text-2xl font-bold leading-snug text-white drop-shadow sm:text-3xl" style={{ overflowWrap: 'anywhere' }}>{story.caption}</p>
            )}
          </div>

          {/* зоны нажатия: слева назад, справа дальше; удержание — пауза */}
          <div className="absolute inset-0 z-10 flex"
            onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)} onPointerCancel={() => setPaused(false)}>
            <button type="button" className="h-full w-1/3 cursor-w-resize" aria-label={t('st.prev')} onClick={prev} />
            <button type="button" className="h-full w-2/3 cursor-e-resize" aria-label={t('st.next')} onClick={next} />
          </div>

          {burst && <span className="st-burst pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 text-7xl">{burst}</span>}

          {/* низ: подпись, мероприятие, реакции или просмотры */}
          <div className="absolute inset-x-0 bottom-0 z-20 space-y-2.5 bg-gradient-to-t from-black/70 to-transparent p-4 pt-10 text-white">
            {story.kind === 'photo' && story.caption && <p className="text-sm drop-shadow" style={{ overflowWrap: 'anywhere' }}>{story.caption}</p>}
            {story.event && (
              <Link href="/events" onClick={onClose} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-medium backdrop-blur hover:bg-white/30">
                <CalendarDays size={14} className="shrink-0" /> <span className="truncate">{story.event.title}</span>
              </Link>
            )}
            {isMine ? (
              <button type="button" onClick={openViewers} className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-medium backdrop-blur hover:bg-white/30">
                <Eye size={16} /> {t('st.viewers')}
              </button>
            ) : (
              <div className="flex justify-between gap-1">
                {STORY_EMOJI.map((e) => (
                  <button key={e} type="button" onClick={() => react(e)} aria-pressed={mine[story.id] === e}
                    className={`rounded-full p-2 text-2xl transition-transform active:scale-125 ${mine[story.id] === e ? 'bg-white/30 scale-110' : 'hover:bg-white/15'}`}>
                    {e}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* кто посмотрел (только автор) */}
          {viewers && (
            <div className="absolute inset-x-0 bottom-0 z-30 max-h-[60%] overflow-y-auto rounded-t-2xl p-4" style={{ background: 'var(--color-surface)', color: 'var(--color-text)' }}>
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-1.5 font-semibold"><Eye size={16} /> {t('st.seen_by', { n: viewers.length })}</p>
                <button type="button" onClick={() => setViewers(null)} className="rounded-full p-1.5 opacity-70 hover:opacity-100" aria-label={t('common.close')}><X size={18} /></button>
              </div>
              {!viewers.length ? (
                <p className="py-6 text-center text-sm opacity-60">{t('st.no_views')}</p>
              ) : (
                <ul className="space-y-2">
                  {viewers.map((v) => (
                    <li key={v.viewer_id} className="flex items-center gap-2.5 text-sm">
                      <Avatar name={v.name} avatarUrl={v.avatar} size={32} />
                      <span className="min-w-0 flex-1 truncate">{v.name}</span>
                      {v.emoji && <span className="text-lg">{v.emoji}</span>}
                      <span className="shrink-0 text-xs opacity-60">{ago(v.viewed_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}
