"use client";

import { Languages } from "lucide-react";
import { LANGS, isLang } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";

export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { lang, setLang, t } = useI18n();

  return (
    <label
      className={`inline-flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400 ${className}`}
    >
      <Languages size={16} strokeWidth={1.5} aria-hidden />
      <span className="sr-only">{t("common.language")}</span>
      <select
        value={lang}
        onChange={(e) => {
          if (isLang(e.target.value)) setLang(e.target.value);
        }}
        className="bg-background text-foreground border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20"
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
