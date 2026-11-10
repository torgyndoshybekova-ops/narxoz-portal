import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";

const securityHeaders: { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

// Режим локальной сети: Supabase запущен рядом (адрес вида http://192.168.x.x:54321)
const lan = process.env.LAN_MODE === 'true';
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const lanSupabase = lan && supabaseUrl ? new URL(supabaseUrl) : null;

// Политика безопасности контента (CSP).
// Включено сразу (ничего не ломает): портал нельзя встроить в чужой сайт, нет плагинов,
// нельзя подменить <base> и отправить форму на чужой адрес.
// Строгая часть (скрипты, запросы, картинки — только свои адреса и Supabase) пока в режиме
// «только отчёт»: нарушения видны в консоли браузера; когда их нет — можно сделать обязательной.
const supaOrigin = supabaseUrl ? new URL(supabaseUrl).origin : '';
const supaWs = supaOrigin.replace(/^http/, 'ws');
const dev = process.env.NODE_ENV === 'development';
const cspBase = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";
const cspStrict = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supaOrigin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supaOrigin} ${supaWs}`,
  `media-src 'self' blob: ${supaOrigin}`,
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "manifest-src 'self'",
  cspBase,
].join('; ');
securityHeaders.push(
  { key: 'Content-Security-Policy', value: cspBase },
  { key: 'Content-Security-Policy-Report-Only', value: cspStrict },
);

const nextConfig: NextConfig = {
  // Отдельная папка сборки для LAN-режима, чтобы не ломать обычную сборку
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [{ source: '/:path*', headers: lan ? securityHeaders.filter((h) => h.key !== 'Strict-Transport-Security') : securityHeaders }];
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
