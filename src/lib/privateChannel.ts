'use client'

import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

type Cfg = { broadcast?: { self?: boolean }; presence?: { key?: string } }

// Закрытый канал Realtime (пускают только по правилам в realtime.messages, миграция 000014).
// На открытый канал не переходим никогда: иначе «в сети» и «печатает» мог бы слушать посторонний.
// Если база ответила «нет прав» — правила в этой базе не применены (`supabase migration up`):
// пишем подсказку в консоль, а «в сети»/«печатает» просто не работают, пока миграцию не применят.
export function privateChannel(
  supabase: SupabaseClient,
  topic: string,
  config: Cfg,
  bind: (ch: RealtimeChannel) => RealtimeChannel,
  onReady?: (ch: RealtimeChannel) => void,
) {
  let ch: RealtimeChannel
  let closed = false
  const open = () => {
    const c = bind(supabase.channel(topic, { config: { ...config, private: true } }))
    ch = c
    c.subscribe((status, err) => {
      if (closed || c !== ch) return
      if (status === 'SUBSCRIBED') onReady?.(c)
      else if (status === 'CHANNEL_ERROR' && /unauthori|permission|denied/i.test(err?.message || '')) {
        console.warn(`[realtime] нет доступа к закрытому каналу «${topic}» — примените миграцию 000014 (supabase migration up).`)
      }
    })
  }
  open()
  return {
    get: () => ch,
    remove: () => {
      closed = true
      void supabase.removeChannel(ch)
    },
  }
}
