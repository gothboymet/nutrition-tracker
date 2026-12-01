"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import { TKey } from "@/lib/i18n/dictionaries";

const CONTACT = "artyom12213@gmail.com";

const SECTIONS: [TKey, TKey][] = [
  ["terms.whatH", "terms.what"],
  ["terms.medicalH", "terms.medical"],
  ["terms.doctorH", "terms.doctor"],
  ["terms.dataH", "terms.data"],
  ["terms.storageH", "terms.storage"],
  ["terms.riskH", "terms.risk"],
  ["terms.ageH", "terms.age"],
  ["terms.changesH", "terms.changes"],
];

// Public page (no login needed). Accepted once on first sign-in (TermsGate).
export default function TermsPage() {
  const { t } = useI18n();

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>

      <main className="max-w-2xl mx-auto px-6 pt-20 pb-12 space-y-6">
        <div className="space-y-2">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Nutrition Tracker</p>
          <h1 className="text-2xl font-semibold tracking-tight">{t("terms.title")}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("terms.intro")}</p>
        </div>

        {SECTIONS.map(([h, body]) => (
          <section key={h} className="space-y-1">
            <h2 className="text-base font-medium">{t(h)}</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-300">{t(body)}</p>
          </section>
        ))}

        <section className="space-y-1">
          <h2 className="text-base font-medium">{t("privacy.contactH")}</h2>
          <a href={`mailto:${CONTACT}`} className="text-sm underline underline-offset-2">
            {CONTACT}
          </a>
        </section>

        <div className="pt-4 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span>{t("terms.updated")}</span>
          <Link href="/login" className="hover:text-foreground transition">
            {t("auth.backToLogin")}
          </Link>
        </div>
      </main>
    </div>
  );
}
