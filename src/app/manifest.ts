import type { MetadataRoute } from 'next'

// Портал устанавливается на телефон и компьютер как приложение (PWA): иконка, полный экран, без адресной строки
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NARXOZ — портал колледжа',
    short_name: 'NARXOZ',
    description: 'Оценки, расписание, сообщения и сервисы Экономического колледжа Университета Нархоз',
    id: '/',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FAF9F7',
    theme_color: '#C41230',
    lang: 'ru',
    categories: ['education'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Расписание', url: '/schedule', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Оценки', url: '/grades', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Сообщения', url: '/messages', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  }
}
