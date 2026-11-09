import { createClient as createSupabaseClient } from '@supabase/supabase-js'

// Клиент с сервисным ключом (обходит RLS) — ТОЛЬКО на сервере.
export function createAdminClient() {
  if (typeof window !== 'undefined') throw new Error('createAdminClient: только на сервере')
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}
