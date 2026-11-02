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
