"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ScanBarcode, Dumbbell, Ruler, NotebookPen } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n/client";
import { TKey } from "@/lib/i18n/dictionaries";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";

const FEATURES: { icon: typeof Dumbbell; text: TKey }[] = [
  { icon: CalendarDays, text: "landing.f1" },
  { icon: ScanBarcode, text: "landing.f2" },
  { icon: Dumbbell, text: "landing.f3" },
  { icon: Ruler, text: "landing.f4" },
  { icon: NotebookPen, text: "landing.f5" },
];

// Public home page: what the app is, how to start, privacy link.
// Signed-in users go straight to their day.
export default function Home() {
  const router = useRouter();
  const { t } = useI18n();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/day");
    });
  }, [router]);

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>

      <main className="max-w-xl mx-auto px-6 pt-24 pb-12 space-y-8">
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={56} height={56} className="rounded-2xl" />
          <h1 className="text-2xl font-semibold tracking-tight">Nutrition Tracker</h1>
          <p className="text-zinc-600 dark:text-zinc-300">{t("landing.tagline")}</p>
        </div>

        <ul className="space-y-3">
          {FEATURES.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-3 text-sm text-zinc-600 dark:text-zinc-300">
              <Icon size={18} strokeWidth={1.5} className="shrink-0 mt-0.5 text-foreground" aria-hidden />
              <span>{t(text)}</span>
            </li>
          ))}
        </ul>

        <div className="space-y-3">
          <Link
            href="/login"
            className="block w-full text-center bg-foreground text-background py-2.5 rounded-lg text-sm hover:opacity-90 transition"
          >
            {t("landing.start")}
          </Link>
          <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">{t("landing.languages")}</p>
        </div>

        <p className="text-xs text-center text-zinc-500 dark:text-zinc-400">{t("profile.disclaimer")}</p>

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex justify-center gap-4 text-xs">
          <Link href="/terms" className="text-zinc-500 dark:text-zinc-400 hover:text-foreground transition">
            {t("terms.title")}
          </Link>
          <Link href="/privacy" className="text-zinc-500 dark:text-zinc-400 hover:text-foreground transition">
            {t("privacy.title")}
          </Link>
        </div>
      </main>
    </div>
  );
}
