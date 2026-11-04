import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { COOKIE_SECURE } from '@/lib/supabase/cookieSecure'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookieOptions: {
          secure: COOKIE_SECURE,
        },
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            )
            supabaseResponse = NextResponse.next({ request })
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    const {
      data: { user },
    } = await supabase.auth.getUser()

    // ---- двухфакторная защита ----
    const path = request.nextUrl.pathname
    const free = /^\/(mfa|login|register|forgot-password|reset-password|offline|api\/auth|api\/health)(\/|$)/.test(path)
    if (user && !free) {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal && aal.currentLevel !== 'aal2') {
        // нужен ли код: второй фактор уже настроен — да; иначе спрашиваем базу, обязателен ли он для роли
        // (ответ «не обязателен» запоминаем на 30 минут, чтобы не спрашивать на каждой странице)
        let need = aal.nextLevel === 'aal2'
        const cacheKey = `${user.id}:0`
        if (!need && request.cookies.get('mfa_req')?.value !== cacheKey) {
          const { data: req } = await supabase.rpc('mfa_my_required')
          need = req === true
          if (!need) supabaseResponse.cookies.set('mfa_req', cacheKey, { path: '/', maxAge: 1800, sameSite: 'lax', httpOnly: true, secure: COOKIE_SECURE })
        }
        if (need) {
          if (path.startsWith('/api/')) return NextResponse.json({ error: 'mfa_required' }, { status: 401 })
          const url = request.nextUrl.clone()
          url.pathname = '/mfa'
          url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`
          const res = NextResponse.redirect(url)
          // обновлённые cookie сессии переносим в ответ-перенаправление
          supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
          return res
        }
      }
    }

    if (user) {
      try {
        // день по Алматы — как в bump_streak()
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
        const streakCookie = request.cookies.get('streak_checked')?.value

        if (streakCookie !== today) {
          await supabase.rpc('bump_streak')
          supabaseResponse.cookies.set('streak_checked', today, {
            path: '/',
            maxAge: 60 * 60 * 26,
            sameSite: 'lax',
            httpOnly: true,
            secure: COOKIE_SECURE,
          })
        }
      } catch {
        // фича "стрик" необязательна, не должна ломать доступ к сайту
      }
    }
  } catch (err) {
    // middleware никогда не должен ронять страницу целиком —
    // при любой непредвиденной ошибке просто пропускаем запрос дальше
    console.error('middleware error:', err)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/health|sw.js|offline.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
