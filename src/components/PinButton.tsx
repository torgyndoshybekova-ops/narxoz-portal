'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pin } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function PinButton({ eventId, pinned }: { eventId: string; pinned: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function toggle() {
    setBusy(true)
    await createClient().from('events').update({ pinned: !pinned }).eq('id', eventId)
    setBusy(false)
    router.refresh()
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={pinned}
      aria-label={pinned ? 'Открепить' : 'Закрепить'}
      title={pinned ? 'Открепить' : 'Закрепить'}
      className="ml-auto p-1.5 rounded-full disabled:opacity-50"
      style={{ color: pinned ? 'var(--color-primary)' : '#9A958F' }}
    >
      <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
    </button>
  )
}
