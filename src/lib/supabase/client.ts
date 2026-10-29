import { createBrowserClient } from '@supabase/ssr'
import { COOKIE_SECURE } from './cookieSecure'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        secure: COOKIE_SECURE,
      },
    }
  )
}
