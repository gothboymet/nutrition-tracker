"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";

// Bump when the terms change in a way users must accept again.
export const TERMS_VERSION = "2026-12-01";

// Shown once to every signed-in user (email or Google) until they accept the
// terms. The acceptance and its date are kept in the user's own account data.
export default function TermsGate() {
  const { t } = useI18n();
  const [needed, setNeeded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Local session read — no network request.
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user && user.user_metadata?.terms_version !== TERMS_VERSION) setNeeded(true);
    });
  }, []);

  if (!needed) return null;

  const accept = async () => {
    setSaving(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({
      data: { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() },
    });
    setSaving(false);
    if (error) {
      console.error(error);
      setError(t("terms.gate.error"));
      return;
    }
    setNeeded(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-gate-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-background text-foreground p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="terms-gate-title" className="text-lg font-semibold tracking-tight">
            {t("terms.gate.title")}
          </h2>
          <LanguageSwitcher />
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {t("terms.gate.text")}
        </p>
        <div className="flex gap-4 text-sm">
          <Link href="/terms" target="_blank" className="underline underline-offset-2">
            {t("terms.gate.read")}
          </Link>
          <Link href="/privacy" target="_blank" className="underline underline-offset-2">
            {t("privacy.title")}
          </Link>
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <button
          type="button"
          onClick={accept}
          disabled={saving}
          className="w-full bg-foreground text-background py-2.5 rounded-lg text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
        >
          {saving ? t("common.saving") : t("terms.gate.accept")}
        </button>
      </div>
    </div>
  );
}
