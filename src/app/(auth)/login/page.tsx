"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";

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

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/day" },
    });
    // On success the browser leaves for Google; we only get here on failure.
    if (error) {
      setError(t("auth.genericError"));
      setLoading(false);
    }
  };

  const handleEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSubmit();
    }
  };

  return (
    <div className="relative min-h-screen bg-background text-foreground flex items-center justify-center">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
      <div className="max-w-sm w-full px-6 py-8 space-y-6">

        <h1 className="text-xl font-semibold tracking-tight text-center">
          Nutrition Tracker
        </h1>

        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">

          {mode !== "reset" && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 border border-zinc-300 dark:border-zinc-700 py-2 rounded-lg text-base sm:text-sm hover:bg-zinc-100 dark:hover:bg-zinc-900 transition disabled:opacity-50"
              >
                <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
                  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
                </svg>
                {t("auth.google")}
              </button>
              <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
                {t("auth.or")}
                <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </>
          )}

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

        <p className="text-center text-xs flex justify-center gap-4">
          <a href="/terms" className="text-zinc-500 dark:text-zinc-400 hover:text-foreground transition">
            {t("auth.terms")}
          </a>
          <a href="/privacy" className="text-zinc-500 dark:text-zinc-400 hover:text-foreground transition">
            {t("auth.privacy")}
          </a>
        </p>
      </div>
    </div>
  );
}