import type { NextConfig } from "next";

const securityHeaders = [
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
          ]
        : []),
    ],
  },
};

export default nextConfig;
