import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { COOKIE_SECURE } from './cookieSecure'

export async function createClient() {
  const cookieStore = await cookies()

  // в HTTPS-режиме локальной сети сервер ходит в базу напрямую (localhost), без сертификата
  return createServerClient(
    process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        secure: COOKIE_SECURE,
      },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // игнорируем — вызывается из Server Component,
            // middleware обновит сессию отдельно
          }
        },
      },
    }
  )
}
