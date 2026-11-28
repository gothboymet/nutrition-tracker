// Language settings shared by the server (first render) and the browser.

export const LANGS = [
  { code: "en", name: "English", locale: "en-GB" },
  { code: "de", name: "Deutsch", locale: "de-DE" },
  { code: "uk", name: "Українська", locale: "uk-UA" },
  { code: "ru", name: "Русский", locale: "ru-RU" },
] as const;

export type Lang = (typeof LANGS)[number]["code"];

export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "lang";

export const isLang = (value: unknown): value is Lang =>
  LANGS.some((l) => l.code === value);

export const localeOf = (lang: Lang) =>
  LANGS.find((l) => l.code === lang)?.locale ?? "en-GB";

/** Picks the best language from an Accept-Language header or navigator.languages. */
export function detectLang(preferred: string | readonly string[] | null | undefined): Lang {
  const list = Array.isArray(preferred)
    ? preferred
    : String(preferred || "")
        .split(",")
        .map((part) => part.split(";")[0]);
  for (const raw of list) {
    const code = raw.trim().toLowerCase().split("-")[0];
    if (isLang(code)) return code;
    if (code === "be") return "ru";
  }
  return DEFAULT_LANG;
}
