import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import FloatingTools from "@/components/FloatingTools";
import OfflineGuard from "@/components/OfflineGuard";
import SplashIntro from "@/components/SplashIntro";
import { LangProvider } from "@/lib/i18n/client";
import { getLang, getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import GlobalBackground from "@/components/GlobalBackground";
import { normalizeSettings, normalizeType } from "@/lib/background";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  // google=notranslate: в портале свои языки, браузер не предлагает «перевести страницу»
  return {
    title: t("meta.title"),
    description: t("meta.desc"),
    other: { google: "notranslate" },
    // установка на телефон (PWA): иконка и запуск на весь экран на iPhone
    icons: { apple: "/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "NARXOZ", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { themeColor: "#C41230" };

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const theme = cookieStore.get("theme")?.value === "dark" ? "dark" : "light";
  const lang = await getLang();

  // Фон и акцент пользователя: только для вошедших (страницы входа остаются как были)
  let bg: { type: ReturnType<typeof normalizeType>; settings: ReturnType<typeof normalizeSettings> } | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data } = await supabase.from("profiles").select("chat_background, bg_settings").eq("id", user.id).maybeSingle();
      bg = { type: normalizeType(data?.chat_background), settings: normalizeSettings(data?.bg_settings) };
    }
  } catch {
    bg = null;
  }

  return (
    <html lang={lang} translate="no" data-theme={theme} suppressHydrationWarning>
      <head>
        {/* основные шрифты — заранее, чтобы текст не «прыгал» */}
        <link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/inter-cyrillic-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('portal-anim')==='off')document.documentElement.dataset.anim='off'}catch(e){};try{var d=document.documentElement,ss=sessionStorage;if(d.dataset.anim==='off'||ss.getItem('nx-splash')||matchMedia('(prefers-reduced-motion: reduce)').matches)d.dataset.splash='skip';else{d.dataset.splash='play';ss.setItem('nx-splash','1')}}catch(e){document.documentElement.dataset.splash='skip'};window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwa=e})" }} />
        {/* заставка NC при первом заходе; повторно в той же сессии — скрыта скриптом выше */}
        <SplashIntro />
        <LangProvider lang={lang}>
          {bg && <GlobalBackground initial={bg} />}
          <div id="lang-root">{children}</div>
          <FloatingTools />
          <OfflineGuard />
        </LangProvider>
      </body>
    </html>
  );
}
