// Service worker портала: если страницу открывают без связи, показываем офлайн-страницу с роботом.
// Обычные запросы не кешируются — портал всегда получает свежие данные.
const CACHE = 'narxoz-offline-v4'
const OFFLINE = '/offline.html'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)))
})

// ---------- Web Push: показать уведомление и открыть портал по нажатию ----------
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: e.data ? e.data.text() : '' } }
  const title = String(d.title || 'Narxoz Portal').slice(0, 120)
  // ссылка — только внутренняя (начинается с одного «/»)
  const link = typeof d.link === 'string' && d.link.startsWith('/') && !d.link.startsWith('//') ? d.link : '/dashboard'
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 300),
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || undefined,
    data: { link },
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  // открываем только страницы своего портала: внешний адрес в уведомлении (если когда-нибудь попадёт) — на главную
  let url = new URL('/dashboard', self.location.origin).href
  try {
    const u = new URL(e.notification.data?.link || '/dashboard', self.location.origin)
    if (u.origin === self.location.origin) url = u.href
  } catch {}
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const same = all.find((c) => new URL(c.url).origin === self.location.origin)
    if (same) { await same.focus(); return same.navigate(url) }
    return self.clients.openWindow(url)
  })())
})
