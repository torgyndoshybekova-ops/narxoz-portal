import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import ThemeToggle from "@/components/ThemeToggle";
import AnimationToggle from "@/components/AnimationToggle";
import OfflineGuard from "@/components/OfflineGuard";
import { LangProvider } from "@/lib/i18n/client";
import { getLang, getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import GlobalBackground from "@/components/GlobalBackground";
import { normalizeSettings, normalizeType } from "@/lib/background";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  // google=notranslate: в портале свои языки, браузер не предлагает «перевести страницу»
  return { title: t("meta.title"), description: t("meta.desc"), other: { google: "notranslate" } };
}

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
      <body className={`${inter.variable} ${spaceGrotesk.variable} font-sans antialiased`}>
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('portal-anim')==='off')document.documentElement.dataset.anim='off'}catch(e){}" }} />
        <LangProvider lang={lang}>
          {bg && <GlobalBackground initial={bg} />}
          <div id="lang-root">{children}</div>
          <ThemeToggle />
          <AnimationToggle />
          <OfflineGuard />
        </LangProvider>
      </body>
    </html>
  );
}
