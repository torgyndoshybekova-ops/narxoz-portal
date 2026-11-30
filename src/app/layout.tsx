import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import FloatingTools from "@/components/FloatingTools";
import OfflineGuard from "@/components/OfflineGuard";
import SplashIntro from "@/components/SplashIntro";
import { LangProvider } from "@/lib/i18n/client";
import { getLang, getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import GlobalBackground from "@/components/GlobalBackground";
import NavProgress from "@/components/NavProgress";
import CallProvider from "@/components/calls/CallProvider";
import { Suspense } from "react";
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
  // nonce из proxy.ts — без него строгий CSP не даст выполнить встроенный скрипт ниже
  const nonce = (await headers()).get("x-nonce") ?? undefined;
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
        {/* после перезагрузки — сразу вверх страницы: Safari возвращал старую прокрутку, и страница «уезжала» вниз */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: "try{if('scrollRestoration' in history)history.scrollRestoration='manual'}catch(e){};try{var am=localStorage.getItem('portal-anim');if(am==='off'||am==='calm')document.documentElement.dataset.anim=am}catch(e){};try{var d=document.documentElement,ls=localStorage,ss=sessionStorage,day=new Date(Date.now()+18e6).toISOString().slice(0,10),md=day.slice(5),occ=(md>='12-25'||md<='01-02')?'newyear':(md>='03-21'&&md<='03-23')?'nauryz':md==='09-01'?'sept1':md==='12-16'?'indep':'',h=(new Date().getUTCHours()+5)%24,tod=h<5?'night':h<12?'morning':h<18?'day':'evening',k='',v=['push','dodge','slam'][Math.floor(Math.random()*3)],g=occ||tod,o='';if(d.dataset.anim||matchMedia('(prefers-reduced-motion: reduce)').matches){}else if(ss.getItem('nx-splash-next')){k='short'}else if(!ls.getItem('nx-splash-seen')){k='full';v='push';g='welcome';o=occ}else if(occ&&ls.getItem('nx-splash-occ')!==occ+day.slice(0,4)){k='full';o=occ}else if(ls.getItem('nx-splash-day')!==day){k='short'}ss.removeItem('nx-splash-next');if(k){d.dataset.splash='play';d.dataset.splashKind=k;d.dataset.splashVar=v;d.dataset.splashGreet=g;if(o)d.dataset.splashOcc=o;ls.setItem('nx-splash-seen','1');ls.setItem('nx-splash-day',day);if(o)ls.setItem('nx-splash-occ',o+day.slice(0,4))}else d.dataset.splash='skip'}catch(e){document.documentElement.dataset.splash='skip'};window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwa=e})" }} />
        {/* полоска загрузки сверху: видно, что нажатие сработало и страница грузится */}
        <Suspense fallback={null}><NavProgress /></Suspense>
        <LangProvider lang={lang}>
          {/* заставка NC: когда и какую показать, решил скрипт выше (первый заход, раз в день, праздник) */}
          <SplashIntro />
          {bg && <GlobalBackground initial={bg} />}
          {/* звонки (голос и видео): стоят здесь, чтобы разговор не обрывался при переходе между страницами */}
          <CallProvider>
            <div id="lang-root">{children}</div>
            <FloatingTools />
            <OfflineGuard />
          </CallProvider>
        </LangProvider>
      </body>
    </html>
  );
}
