import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";

const securityHeaders: { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

// Режим локальной сети: Supabase запущен рядом (адрес вида http://192.168.x.x:54321)
const lan = process.env.LAN_MODE === 'true';
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const lanSupabase = lan && supabaseUrl ? new URL(supabaseUrl) : null;

// Политика безопасности контента (CSP).
// Базовая часть — для всех ответов (и для файлов, мимо которых проходит proxy): портал нельзя
// встроить в чужой сайт, нет плагинов, нельзя подменить <base> и отправить форму на чужой адрес.
// Полная обязательная политика со скриптами по nonce — в src/lib/csp.ts, её ставит src/proxy.ts.
const cspBase = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";
securityHeaders.push({ key: 'Content-Security-Policy', value: cspBase });

const nextConfig: NextConfig = {
  // Отдельная папка сборки для LAN-режима, чтобы не ломать обычную сборку
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [
      { source: '/:path*', headers: lan ? securityHeaders.filter((h) => h.key !== 'Strict-Transport-Security') : securityHeaders },
      // картинки из public/ идут мимо proxy (нет nonce-CSP): SVG, открытый напрямую, не может выполнить скрипт
      { source: '/:all*(svg)', headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox" }] },
    ];
  },
  images: {
    ...(lan ? { dangerouslyAllowLocalIP: true } : {}),
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'chztbaeerbesuosdddyv.supabase.co',
      },
      ...(lanSupabase
        ? [
            {
              protocol: lanSupabase.protocol.replace(':', '') as 'http' | 'https',
              hostname: lanSupabase.hostname,
              port: lanSupabase.port,
            },
            // картинки, загруженные раньше по старому адресу базы (отдельный порт 8443)
            { protocol: 'https' as const, hostname: lanSupabase.hostname, port: '8443' },
          ]
        : []),
    ],
  },
};

// Vercel BotID — невидимая защита от ботов (вход, регистрация, сброс пароля). В офлайн-режиме
// колледжа (LAN) её нет: там остаётся своя проверка из src/lib/human.ts.
nextConfig.env = { ...(nextConfig.env || {}), NEXT_PUBLIC_BOTID: lan ? '0' : '1' };
export default lan ? nextConfig : withBotId(nextConfig);
