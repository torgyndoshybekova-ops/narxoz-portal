import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { COOKIE_SECURE } from '@/lib/supabase/cookieSecure'
import { buildCsp } from '@/lib/csp'

// ---- подпись cookie mfa_req (HMAC): подделать «2FA не нужна» нельзя ----
const MFA_TTL = 300 // секунд
const MFA_SECRET = process.env.HUMAN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
let mfaKey: Promise<CryptoKey> | null = null
function hmacKey() {
  mfaKey ??= crypto.subtle.importKey('raw', new TextEncoder().encode('mfa_req:' + MFA_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return mfaKey
}
async function mfaSig(userId: string, exp: number) {
  const buf = await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(`${userId}.${exp}`))
  return Buffer.from(buf).toString('base64url')
}
async function mfaCacheValid(value: string | undefined, userId: string) {
  if (!MFA_SECRET || !value) return false
  const [id, expS, sig] = value.split('.')
  const exp = Number(expS)
  if (id !== userId || !(exp > Date.now() / 1000) || !sig) return false
  const want = await mfaSig(userId, exp)
  // сравнение без раннего выхода
  if (want.length !== sig.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i)
  return diff === 0
}

// проверка 2FA не удалась (сбой сети/базы) — не пускаем дальше, а просим обновить страницу
function unavailable(path: string) {
  if (path.startsWith('/api/')) return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: { 'Retry-After': '5' } })
  return new NextResponse(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Narxoz</title>' +
      '<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100dvh;margin:0;text-align:center;padding:16px">' +
      '<div><p>Сервис временно недоступен. Обновите страницу через несколько секунд.</p><p>Қызмет уақытша қолжетімсіз. Бірнеше секундтан кейін бетті жаңартыңыз.</p><p>Service is temporarily unavailable. Please refresh in a few seconds.</p>' +
      '<p><a href="">↻</a></p></div></body>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '5', 'Cache-Control': 'no-store' } },
  )
}

export async function proxy(request: NextRequest) {
  // одноразовый nonce: Next.js сам ставит его своим <script>, чужой скрипт без него не выполнится
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64')
  const csp = buildCsp(nonce, request.nextUrl.pathname)
  const reqHeaders = new Headers(request.headers)
  reqHeaders.set('x-nonce', nonce)
  reqHeaders.set('Content-Security-Policy', csp)
  const next = () => NextResponse.next({ request: { headers: reqHeaders } })
  const withCsp = <T extends NextResponse>(res: T) => { res.headers.set('Content-Security-Policy', csp); return res }
  let supabaseResponse = next()
  const path = request.nextUrl.pathname
  // present — презентация для защиты: личных данных нет, открывается без входа
  const free = /^\/(mfa|login|register|forgot-password|reset-password|offline|present|api\/auth|api\/health)(\/|$)/.test(path)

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
            // обновлённые cookie — и в заголовок запроса, который увидят страницы
            reqHeaders.set('cookie', request.cookies.toString())
            supabaseResponse = next()
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    // «мёртвая» сессия: в браузере остался cookie от базы, которая этой сессии уже не знает
    // (сброс локальной базы, смена облако ↔ локальная сеть, выход на другом устройстве).
    // Стираем такие cookie — иначе каждая страница снова пытается обновить токен и сыплет ошибками в лог.
    const dead = authError && 'code' in authError && ['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found'].includes(String(authError.code))
    if (!user && dead) {
      for (const c of request.cookies.getAll()) {
        if (/^sb-.+-auth-token/.test(c.name)) supabaseResponse.cookies.set(c.name, '', { path: '/', maxAge: 0 })
      }
    }

    // ---- двухфакторная защита ----
    if (user && !free) {
      try {
        const { data: aal, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aalErr || !aal) return withCsp(unavailable(path))
        if (aal.currentLevel !== 'aal2') {
          // нужен ли код: второй фактор уже настроен — да; иначе спрашиваем базу, обязателен ли он для роли
          // (ответ «не обязателен» запоминаем на 5 минут в подписанной cookie)
          let need = aal.nextLevel === 'aal2'
          if (!need && !(await mfaCacheValid(request.cookies.get('mfa_req')?.value, user.id))) {
            const { data: req, error: reqErr } = await supabase.rpc('mfa_my_required')
            if (reqErr) {
              // функции нет (миграция не применена) — 2FA по ролям ещё не включена; любой другой сбой — не пускаем
              if (!/PGRST202|Could not find the function/i.test(`${reqErr.code} ${reqErr.message}`)) return withCsp(unavailable(path))
            } else {
              need = req === true
            }
            if (!need && !reqErr && MFA_SECRET) {
              const exp = Math.floor(Date.now() / 1000) + MFA_TTL
              supabaseResponse.cookies.set('mfa_req', `${user.id}.${exp}.${await mfaSig(user.id, exp)}`, { path: '/', maxAge: MFA_TTL, sameSite: 'lax', httpOnly: true, secure: COOKIE_SECURE })
            }
          }
          if (need) {
            if (path.startsWith('/api/')) return NextResponse.json({ error: 'mfa_required' }, { status: 401 })
            const url = request.nextUrl.clone()
            url.pathname = '/mfa'
            url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`
            const res = NextResponse.redirect(url)
            // обновлённые cookie сессии переносим в ответ-перенаправление
            supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
            return withCsp(res)
          }
        }
      } catch (err) {
        // проверка 2FA не должна молча пропускать запрос (fail-closed)
        console.error('mfa check error:', err)
        return withCsp(unavailable(path))
      }
    }

    if (user) {
      try {
        // день по Алматы — как в bump_streak()
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
        const streakCookie = request.cookies.get('streak_checked')?.value

        // отметка своя у каждого пользователя: другой вход на том же компьютере проверит свою серию
        if (streakCookie !== `${user.id}:${today}`) {
          const { data: bump, error: bumpErr } = await supabase.rpc('bump_streak')
          const b = (Array.isArray(bump) ? bump[0] : bump) as { streak_count?: number; is_new_day?: boolean } | null
          // новый день серии — сигнал для экрана-празднования (StreakCelebration читает и сразу удаляет)
          if (b?.is_new_day && b.streak_count) {
            supabaseResponse.cookies.set('streak_new', String(b.streak_count), { path: '/', maxAge: 60 * 60 * 20, sameSite: 'lax', secure: COOKIE_SECURE })
          }
          if (!bumpErr) supabaseResponse.cookies.set('streak_checked', `${user.id}:${today}`, {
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
    console.error('middleware error:', err)
    // сбой до проверки 2FA: если человек вошёл (есть cookie сессии) — не пропускаем (fail-closed),
    // иначе это страница для гостя, её проверит сама страница
    if (!free && request.cookies.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) {
      const res = unavailable(path)
      res.headers.set('Content-Security-Policy', csp)
      return res
    }
  }

  supabaseResponse.headers.set('Content-Security-Policy', csp)
  return supabaseResponse
}

export const config = {
  // /.well-known/ — без проверки входа: там assetlinks.json для Android-приложения (TWA), Google читает его без авторизации
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/health|sw.js|offline.html|manifest.webmanifest|\\.well-known/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp3)$).*)',
  ],
}
