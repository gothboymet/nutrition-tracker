"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe } from "lucide-react";
import { LANGS } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";

// Compact language picker for the header: "🌐 RU" opens a small list with
// each language written in itself.
export default function LanguageMenu() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={t("common.language")}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t("common.language")}
        className="flex items-center gap-1 p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
      >
        <Globe size={16} />
        <span className="text-xs font-medium uppercase tabular-nums">{lang}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 z-50 min-w-40 py-1 bg-background border border-zinc-200 dark:border-zinc-800 rounded-lg shadow-lg"
        >
          {LANGS.map((l) => (
            <button
              key={l.code}
              role="menuitemradio"
              aria-checked={l.code === lang}
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                l.code === lang ? "text-foreground font-medium" : "text-zinc-600 dark:text-zinc-300"
              }`}
            >
              {l.name}
              {l.code === lang && <Check size={14} strokeWidth={2} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
