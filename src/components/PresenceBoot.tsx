'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { startPresence, stopPresence } from '@/lib/presence'

// Запускает «в сети» для текущего пользователя (если он это не отключил в профиле).
export default function PresenceBoot() {
  useEffect(() => {
    const supabase = createClient()
    let alive = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !alive) return
      const { data } = await supabase.from('profile_about').select('show_online').eq('id', user.id).maybeSingle()
      if (!alive) return
      startPresence(user.id, data?.show_online ?? true)
    })()
    const { data: sub } = supabase.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_OUT') stopPresence()
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])
  return null
}
