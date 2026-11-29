"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";

export default function ResetPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleUpdate = async () => {
    if (!password) {
      setError(t("auth.enterPassword"));
      return;
    }
    setSaving(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);

    if (error) {
      setError(error.message || t("auth.genericError"));
    } else {
      alert(t("auth.passwordUpdated"));
      router.push("/login");
    }
  };

  return (
    <div className="relative min-h-screen bg-background text-foreground flex items-center justify-center px-6">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
      <div className="space-y-4 w-full max-w-sm">
        <h1 className="text-xl font-semibold tracking-tight">{t("auth.newPasswordTitle")}</h1>
        <input
          type="password"
          placeholder={t("auth.newPassword")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleUpdate();
          }}
          className="w-full bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/30"
        />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button
          onClick={handleUpdate}
          disabled={saving}
          className="w-full bg-foreground text-background py-2 rounded-lg text-base sm:text-sm hover:opacity-90 transition disabled:opacity-50"
        >
          {saving ? t("auth.wait") : t("auth.updatePassword")}
        </button>
      </div>
    </div>
  );
}
