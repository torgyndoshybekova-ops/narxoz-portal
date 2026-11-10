'use client'

// Опрос внутри сообщения (как в WhatsApp): нажать вариант — проголосовать, ещё раз — снять голос.
// Голоса пишет только функция poll_vote() в базе: она проверяет доступ, число ответов и не закрыт ли опрос.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, BarChart3, Lock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import type { PollRow, PollVote } from '@/lib/polls'
import { Modal } from '@/components/chat/ChatExtras'
import Avatar from '@/components/Avatar'

export default function PollCard({ pollId, mine, currentUserId }: { pollId: string; mine: boolean; currentUserId: string }) {
  const { t } = useI18n()
  const supabase = useMemo(() => createClient(), [])
  const [poll, setPoll] = useState<PollRow | null | undefined>(undefined) // undefined — загрузка, null — нет доступа
  const [votes, setVotes] = useState<PollVote[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [showVotes, setShowVotes] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [{ data: p }, { data: v }] = await Promise.all([
      supabase.from('polls').select('id, question, options, multi, closed_at, created_by').eq('id', pollId).maybeSingle(),
      supabase.from('poll_votes').select('user_id, option_idx').eq('poll_id', pollId),
    ])
    setPoll((p as PollRow | null) ?? null)
    setVotes((v as PollVote[] | null) ?? [])
  }, [supabase, pollId])

  useEffect(() => {
    const id = requestAnimationFrame(() => { void load() })
    // живое обновление: чужие голоса и закрытие опроса
    const ch = supabase
      .channel(`poll-${pollId}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poll_votes', filter: `poll_id=eq.${pollId}` }, () => void load())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'polls', filter: `id=eq.${pollId}` }, () => void load())
      .subscribe()
    // снятый голос (DELETE без нового INSERT) realtime по фильтру не присылает — догружаем при возврате на вкладку
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('focus', onFocus)
      void supabase.removeChannel(ch)
    }
  }, [supabase, pollId, load])

  // имена проголосовавших — только когда открыли список
  useEffect(() => {
    if (!showVotes) return
    const ids = [...new Set(votes.map((v) => v.user_id))].filter((id) => !names[id])
    if (!ids.length) return
    let alive = true
    void supabase.from('profiles').select('id, full_name').in('id', ids).then(({ data }) => {
      if (!alive || !data) return
      setNames((n) => ({ ...n, ...Object.fromEntries(data.map((p) => [p.id as string, (p.full_name as string) || '—'])) }))
    })
    return () => { alive = false }
  }, [showVotes, votes, names, supabase])

  if (poll === undefined) return <div className="h-24 w-60 animate-pulse rounded-xl" style={{ background: mine ? 'rgba(255,255,255,.15)' : 'var(--color-border)' }} />
  if (poll === null) return <p className="flex items-center gap-1.5 text-sm italic opacity-80"><BarChart3 size={14} /> {t('poll.unavailable')}</p>

  const closed = !!poll.closed_at
  const voters = new Set(votes.map((v) => v.user_id)).size
  const counts = poll.options.map((_, i) => votes.filter((v) => v.option_idx === i).length)
  const max = Math.max(1, ...counts)
  const myVotes = votes.filter((v) => v.user_id === currentUserId).map((v) => v.option_idx)
  const track = mine ? 'rgba(255,255,255,.25)' : 'var(--color-border)'
  const fill = mine ? '#ffffff' : 'var(--color-primary)'

  async function vote(idx: number) {
    if (!poll || closed || busy) return
    const next = poll.multi
      ? (myVotes.includes(idx) ? myVotes.filter((x) => x !== idx) : [...myVotes, idx])
      : (myVotes.includes(idx) ? [] : [idx])
    const before = votes
    setVotes([...votes.filter((v) => v.user_id !== currentUserId), ...next.map((option_idx) => ({ user_id: currentUserId, option_idx }))])
    setBusy(true)
    const { error } = await supabase.rpc('poll_vote', { p_poll: poll.id, p_options: next })
    setBusy(false)
    if (error) {
      setVotes(before)
      notifyError(dbMsg(error.message, t))
    }
  }

  async function close() {
    if (!poll || !window.confirm(t('poll.close_q'))) return
    const { error } = await supabase.rpc('poll_close', { p_poll: poll.id })
    if (error) return notifyError(dbMsg(error.message, t))
    setPoll({ ...poll, closed_at: new Date().toISOString() })
  }

  return (
    <div className="w-[min(72vw,280px)] pb-4">
      <p className="font-semibold leading-snug whitespace-pre-wrap break-words">{poll.question}</p>
      <p className="mt-0.5 mb-2 flex items-center gap-1 text-[11px] opacity-75">
        {closed ? <><Lock size={11} /> {t('poll.closed')}</> : poll.multi ? t('poll.hint_many') : t('poll.hint_one')}
      </p>
      <div className="space-y-2.5">
        {poll.options.map((opt, i) => {
          const picked = myVotes.includes(i)
          return (
            <button
              key={i}
              type="button"
              onClick={() => void vote(i)}
              disabled={closed}
              className="block w-full text-left disabled:cursor-default"
              aria-pressed={picked}
            >
              <span className="flex items-start gap-2">
                <span
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center border-2 ${poll.multi ? 'rounded-md' : 'rounded-full'}`}
                  style={picked ? { background: fill, borderColor: fill, color: mine ? 'var(--color-primary)' : '#fff' } : { borderColor: mine ? 'rgba(255,255,255,.7)' : 'var(--color-border)' }}
                >
                  {picked && <Check size={11} strokeWidth={3.5} />}
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug break-words">{opt}</span>
                <span className="shrink-0 text-xs font-semibold tabular-nums opacity-80">{counts[i]}</span>
              </span>
              <span className="mt-1 ml-[26px] block h-1.5 overflow-hidden rounded-full" style={{ background: track }}>
                <span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${(counts[i] / max) * 100}%`, background: fill }} />
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2 text-xs" style={{ borderColor: mine ? 'rgba(255,255,255,.25)' : 'var(--color-border)' }}>
        <button type="button" onClick={() => setShowVotes(true)} className="font-semibold underline-offset-2 hover:underline">
          {t('poll.view')} · {t('poll.votes', { n: voters })}
        </button>
        {poll.created_by === currentUserId && !closed && (
          <button type="button" onClick={() => void close()} className="opacity-80 hover:opacity-100">{t('poll.close')}</button>
        )}
      </div>

      {showVotes && (
        <Modal title={poll.question} onClose={() => setShowVotes(false)}>
          {!votes.length ? (
            <p className="py-10 text-center text-sm opacity-60">{t('poll.no_votes')}</p>
          ) : (
            poll.options.map((opt, i) => {
              const who = votes.filter((v) => v.option_idx === i).map((v) => v.user_id)
              if (!who.length) return null
              return (
                <div key={i} className="border-b px-4 py-3 last:border-b-0" style={{ borderColor: 'var(--color-border)' }}>
                  <p className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
                    <span className="min-w-0 break-words">{opt}</span>
                    <span className="shrink-0 text-xs opacity-60">{t('poll.votes', { n: who.length })}</span>
                  </p>
                  <ul className="space-y-1.5">
                    {who.map((id) => (
                      <li key={id} className="flex items-center gap-2 text-sm">
                        <Avatar name={names[id] || '?'} size={24} />
                        <span className="truncate">{id === currentUserId ? t('poll.you') : names[id] || '…'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })
          )}
        </Modal>
      )}
    </div>
  )
}
