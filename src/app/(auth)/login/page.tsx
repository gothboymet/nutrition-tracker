"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useI18n();

  const [mode, setMode] = useState<"login" | "register" | "reset">("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!email) {
      setError(t("auth.enterEmail"));
      return;
    }

    if (mode !== "reset" && !password) {
      setError(t("auth.enterPassword"));
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(t("auth.invalid"));
        setLoading(false);
        return;
      }

      router.push("/day");
    }

    if (mode === "register") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });

      if (error) {
        setError(error.message || t("auth.genericError"));
      } else {
        setMessage(
          data.session
            ? t("auth.created")
            : t("auth.createdConfirm")
        );
        setMode("login");
      }
    }

    if (mode === "reset") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/reset",
      });

      if (error) {
        setError(error.message || t("auth.genericError"));
      } else {
        setMessage(t("auth.resetSent"));
      }
    }

    setLoading(false);
  };

  const handleEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSubmit();
    }
  };

  return (
    <div className="relative min-h-screen bg-background text-foreground flex items-center justify-center">
      <LanguageSwitcher className="absolute top-4 right-4" />
      <div className="max-w-sm w-full px-6 py-8 space-y-6">

        <h1 className="text-xl font-semibold tracking-tight text-center">
          Nutrition Tracker
        </h1>

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">

          {/* Email */}
          <input
            type="email"
            placeholder={t("auth.email")}
            value={email}
            autoFocus
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={handleEnter}
            className="w-full bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/30"
          />

          {/* Password (hidden in reset mode) */}
          {mode !== "reset" && (
            <input
              type="password"
              placeholder={t("auth.password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={handleEnter}
              className="w-full bg-background border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-foreground/30"
            />
          )}

          {/* Main button */}
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full bg-foreground text-background py-2 rounded-lg text-base sm:text-sm hover:opacity-90 transition disabled:opacity-50"
          >
            {loading
              ? t("auth.wait")
              : mode === "login"
              ? t("auth.login")
              : mode === "register"
              ? t("auth.createAccount")
              : t("auth.sendReset")}
          </button>

          {/* Error */}
          {error && (
            <div className="text-sm text-red-600 bg-red-50 dark:bg-red-950 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Success */}
          {message && (
            <div className="text-sm text-green-600 bg-green-50 dark:bg-green-950 dark:text-green-300 border border-green-200 dark:border-green-900 rounded-lg px-3 py-2">
              {message}
            </div>
          )}

          {/* Secondary actions */}
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap justify-between gap-x-4 gap-y-2">

            {mode !== "reset" && (
              <button
                onClick={() =>
                  setMode(mode === "login" ? "register" : "login")
                }
                className="hover:text-foreground transition"
              >
                {mode === "login"
                  ? t("auth.createAccount")
                  : t("auth.haveAccount")}
              </button>
            )}

            {mode === "login" && (
              <button
                onClick={() => setMode("reset")}
                className="hover:text-foreground transition"
              >
                {t("auth.forgot")}
              </button>
            )}

            {mode === "reset" && (
              <button
                onClick={() => setMode("login")}
                className="hover:text-foreground transition"
              >
                {t("auth.backToLogin")}
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}