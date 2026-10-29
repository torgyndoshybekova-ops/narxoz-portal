import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import ThemeToggle from "@/components/ThemeToggle";
import AnimationToggle from "@/components/AnimationToggle";
import { LangProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
});

export const metadata: Metadata = {
  title: "Портал Нархоз колледжа",
  description: "Внутренний портал для преподавателей и студентов",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const theme = cookieStore.get("theme")?.value === "dark" ? "dark" : "light";
  const lang = await getLang();

  return (
    <html lang={lang} data-theme={theme} suppressHydrationWarning>
      <body className={`${inter.variable} ${spaceGrotesk.variable} font-sans antialiased`}>
        <LangProvider lang={lang}>
          <div id="lang-root">{children}</div>
          <ThemeToggle />
          <AnimationToggle />
        </LangProvider>
      </body>
    </html>
  );
}
