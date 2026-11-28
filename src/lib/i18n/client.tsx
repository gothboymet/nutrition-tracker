"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { DEFAULT_LANG, Lang, LANG_COOKIE, localeOf } from "./config";
import { dictionaries, TKey } from "./dictionaries";

type Vars = Record<string, string | number>;

type I18n = {
  lang: Lang;
  locale: string;
  setLang: (lang: Lang) => void;
  t: (key: TKey, vars?: Vars) => string;
};

const I18nContext = createContext<I18n | null>(null);

const format = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;

export function I18nProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  // The choice is remembered in a cookie, so the server renders the right
  // language on the next visit (no flash of English).
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
  }, []);

  const value = useMemo<I18n>(() => {
    const dict = dictionaries[lang] ?? dictionaries[DEFAULT_LANG];
    return {
      lang,
      locale: localeOf(lang),
      setLang,
      t: (key, vars) => format(dict[key] ?? dictionaries.en[key] ?? key, vars),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
