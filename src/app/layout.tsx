import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ThemeProvider from "@/components/theme-provider";
import { cookies, headers } from "next/headers";
import { detectLang, isLang, LANG_COOKIE } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/client";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Nutrition Tracker",
    template: "%s | Nutrition Tracker",
  },
  description: "Minimalistic nutrition tracking app",
  applicationName: "Nutrition Tracker",
  appleWebApp: {
    capable: true,
    title: "Nutrition",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  // Lets iPhones report the notch / home-indicator sizes (safe-area insets),
  // so the bottom tab bar can sit above the home indicator.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Saved choice first, otherwise the browser's language.
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(saved)
    ? saved
    : detectLang((await headers()).get("accept-language"));

  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const saved = localStorage.getItem("theme");
                  const dark = saved
                    ? saved === "dark"
                    : window.matchMedia("(prefers-color-scheme: dark)").matches;
                  if (dark) {
                    document.documentElement.setAttribute("data-theme", "dark");
                  }
                  // Browser/status bar colour follows the app's theme, not the phone's.
                  var setBar = function () {
                    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
                      m.removeAttribute("media");
                      m.setAttribute("content", dark ? "#0a0a0a" : "#ffffff");
                    });
                  };
                  setBar();
                  document.addEventListener("DOMContentLoaded", setBar);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>

      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <I18nProvider initialLang={lang}>
          <ThemeProvider>
            {children}
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
