"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Sun,
  Moon,
  LogOut,
  CalendarDays,
  Apple,
  Dumbbell,
  NotebookPen,
  User,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import LanguageMenu from "@/components/LanguageMenu";
import { TKey } from "@/lib/i18n/dictionaries";

const NAV: { href: string; label: TKey; icon: typeof Apple }[] = [
  { href: "/day", label: "nav.today", icon: CalendarDays },
  { href: "/products", label: "nav.products", icon: Apple },
  { href: "/workouts", label: "nav.workouts", icon: Dumbbell },
  { href: "/notes", label: "nav.notes", icon: NotebookPen },
  { href: "/profile", label: "nav.profile", icon: User },
];

// Desktop: links in the top bar. Phones: a bottom tab bar with icons, so long
// words (e.g. "Тренування", "Kohlenhydrate") never squeeze the layout.
export default function Header() {
  const pathname = usePathname();
  const { t } = useI18n();

  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    // ThemeProvider may have applied the system theme; show the real one.
    if (document.documentElement.getAttribute("data-theme") === "dark") {
      setTheme("dark");
    }
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);

    if (newTheme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }

    localStorage.setItem("theme", newTheme);
  };

  const isActive = (path: string) =>
    pathname === path || pathname.startsWith(path + "/");

  const logout = async () => {
    if (!confirm(t("nav.logoutConfirm"))) return;
    await supabase.auth.signOut();
    location.href = "/login";
  };

  const iconButton =
    "p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition";

  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800 bg-background">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
          <Link href="/day" className="text-sm font-semibold tracking-tight whitespace-nowrap">
            Nutrition Tracker
          </Link>

          <nav className="hidden sm:flex items-center gap-5">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`text-sm whitespace-nowrap transition ${
                  isActive(item.href)
                    ? "text-foreground font-medium"
                    : "text-zinc-500 dark:text-zinc-400 hover:text-foreground"
                }`}
              >
                {t(item.label)}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <LanguageMenu />
            <button onClick={toggleTheme} aria-label={t("nav.theme")} title={t("nav.theme")} className={iconButton}>
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button onClick={logout} aria-label={t("nav.logout")} title={t("nav.logout")} className={iconButton}>
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-background/95 backdrop-blur border-t border-zinc-200 dark:border-zinc-800"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 min-w-0 transition ${
                  active ? "text-foreground" : "text-zinc-400 dark:text-zinc-500"
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2 : 1.5} />
                <span className="w-full px-0.5 text-center text-[10px] leading-tight truncate">
                  {t(item.label)}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
