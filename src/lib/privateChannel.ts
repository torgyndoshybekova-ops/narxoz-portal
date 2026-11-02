'use client'

import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

type Cfg = { broadcast?: { self?: boolean }; presence?: { key?: string } }

// Закрытый канал Realtime (пускают только по правилам в realtime.messages, миграция 000014).
// Если база ответила «нет прав» — значит, правила в этой базе ещё не применены (например, локальная
// база без `supabase migration up`). Тогда переходим на открытый канал, чтобы «в сети» и «печатает»
// не пропадали совсем, и пишем подсказку в консоль. Сетевые сбои на открытый канал не переводят.
export function privateChannel(
  supabase: SupabaseClient,
  topic: string,
  config: Cfg,
  bind: (ch: RealtimeChannel) => RealtimeChannel,
  onReady?: (ch: RealtimeChannel) => void,
) {
  let ch: RealtimeChannel
  let fell = false
  let closed = false
  const open = (isPrivate: boolean) => {
    const c = bind(supabase.channel(topic, { config: { ...config, private: isPrivate } }))
    ch = c
    c.subscribe((status, err) => {
      if (closed || c !== ch) return
      if (status === 'SUBSCRIBED') onReady?.(c)
      else if (status === 'CHANNEL_ERROR' && isPrivate && !fell && /unauthori|permission|denied/i.test(err?.message || '')) {
        fell = true
        console.warn(`[realtime] нет правил для закрытого канала «${topic}» — примените миграцию 000014. Пока работает открытый канал.`)
        void supabase.removeChannel(c).then(() => {
          if (!closed) open(false)
        })
      }
    })
  }
  open(true)
  return {
    get: () => ch,
    remove: () => {
      closed = true
      void supabase.removeChannel(ch)
    },
  }
}
