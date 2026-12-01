// What the person is using — to give install tips that match their phone.
// Only read in the browser (never during server rendering).

export type Platform = "ios" | "android" | "desktop";

export type DeviceInfo = {
  platform: Platform;
  /** Opened from the home-screen icon (already installed). */
  installed: boolean;
  /** Opened inside another app (Instagram, Facebook, TikTok…), where installing isn't possible. */
  inApp: boolean;
  /** Language of the phone itself (menu names are shown in it). */
  phoneLang: string;
};

export function getDevice(): DeviceInfo {
  const ua = navigator.userAgent || "";
  const iPadAsMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const platform: Platform = /iPhone|iPad|iPod/.test(ua) || iPadAsMac
    ? "ios"
    : /Android/.test(ua)
    ? "android"
    : "desktop";

  const installed =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    // iOS Safari's own flag
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  const inApp = /Instagram|FBAN|FBAV|FB_IAB|Line\/|musical_ly|Bytedance|TikTok|Snapchat|Pinterest|; wv\)/i.test(ua);

  return {
    platform,
    installed,
    inApp,
    phoneLang: (navigator.language || "en").slice(0, 2).toLowerCase(),
  };
}

// The name of the phone's own "add to home screen" menu item, in the phone's
// language (which may differ from the language chosen in the app).
const IOS_ADD: Record<string, string> = {
  en: "Add to Home Screen",
  de: "Zum Home-Bildschirm",
  ru: "На экран «Домой»",
  uk: "На початковий екран",
};
const ANDROID_INSTALL: Record<string, string> = {
  en: "Install app",
  de: "App installieren",
  ru: "Установить приложение",
  uk: "Установити додаток",
};

export const iosAddLabel = (lang: string) => IOS_ADD[lang] ?? IOS_ADD.en;
export const androidInstallLabel = (lang: string) => ANDROID_INSTALL[lang] ?? ANDROID_INSTALL.en;

// Chrome on Android offers a one-tap install prompt; keep it for our button.
type InstallPromptEvent = Event & { prompt: () => Promise<void> };
let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    listeners.forEach((l) => l());
  });
}

export const canPromptInstall = () => deferredPrompt !== null;
export const onInstallPromptChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  const e = deferredPrompt;
  deferredPrompt = null;
  await e.prompt();
  return true;
}

// Small per-device memory (nothing about this goes to the database).
export const local = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

/** Counts the days the app was opened on this device (once per day). */
export function countVisitDay(): number {
  const today = new Date().toISOString().slice(0, 10);
  const v = local.get<{ last: string; days: number }>("nt:visits", { last: "", days: 0 });
  if (v.last !== today) {
    v.last = today;
    v.days += 1;
    local.set("nt:visits", v);
  }
  return v.days;
}
