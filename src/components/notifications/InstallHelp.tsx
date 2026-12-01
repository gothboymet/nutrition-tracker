"use client";

import { useEffect, useState } from "react";
import { EllipsisVertical, Ellipsis, Share, SquarePlus, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import {
  androidInstallLabel,
  canPromptInstall,
  countVisitDay,
  iosAddLabel,
  local,
  onInstallPromptChange,
  promptInstall,
} from "@/lib/device";
import { useNotifications } from "./NotificationsProvider";

const BANNER_KEY = "nt:install-banner-hidden-until";
const SNOOZE_DAYS = 14;
const SHOW_FROM_VISIT_DAY = 2;

// Small banner on phones from the 2nd day of use, until installed.
export function InstallBanner() {
  const { t } = useI18n();
  const { device, setInstallOpen } = useNotifications();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!device || device.platform === "desktop" || device.installed) return;
    const days = countVisitDay();
    const hiddenUntil = local.get<number>(BANNER_KEY, 0);
    setShow(days >= SHOW_FROM_VISIT_DAY && Date.now() > hiddenUntil);
  }, [device]);

  if (!show) return null;

  const hide = () => {
    local.set(BANNER_KEY, Date.now() + SNOOZE_DAYS * 86_400_000);
    setShow(false);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
      <div className="flex items-start gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-neutral-900/60 px-4 py-3">
        <p className="flex-1 text-sm text-zinc-700 dark:text-zinc-200">
          {t("install.banner")}{" "}
          <button
            type="button"
            onClick={() => setInstallOpen(true)}
            className="font-medium underline underline-offset-2"
          >
            {t("notif.install.action")}
          </button>
        </p>
        <button
          type="button"
          onClick={hide}
          aria-label={t("install.notNow")}
          title={t("install.notNow")}
          className="shrink-0 p-1 -m-1 rounded-md text-zinc-400 hover:text-foreground transition"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

const Key = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center align-middle mx-0.5 px-1 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-neutral-900">
    {children}
  </span>
);

// Step-by-step help, matched to the phone and browser.
export function InstallSheet() {
  const { t } = useI18n();
  const { device, installOpen, setInstallOpen } = useNotifications();
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    setCanPrompt(canPromptInstall());
    return onInstallPromptChange(() => setCanPrompt(canPromptInstall())) as () => void;
  }, []);

  if (!installOpen || !device) return null;
  const close = () => setInstallOpen(false);
  const lang = device.phoneLang;

  let body: React.ReactNode;
  if (device.installed) {
    body = <p>{t("install.already")}</p>;
  } else if (device.inApp) {
    body = (
      <p>
        {t("install.inApp1")}{" "}
        <Key>
          <Ellipsis size={14} />
        </Key>{" "}
        {t("install.inApp2")}
      </p>
    );
  } else if (device.platform === "ios") {
    body = (
      <ol className="space-y-3 list-decimal pl-5">
        <li>
          {t("install.ios1")}{" "}
          <Key>
            <Share size={14} />
          </Key>{" "}
          {t("install.ios1b")}
        </li>
        <li>
          {t("install.choose")}{" "}
          <Key>
            <SquarePlus size={14} />
            <span className="ml-1 text-xs">{iosAddLabel(lang)}</span>
          </Key>{" "}
          {t("install.scroll")}
        </li>
        <li>{t("install.ios3")}</li>
      </ol>
    );
  } else if (device.platform === "android" && canPrompt) {
    body = (
      <div className="space-y-3">
        <p>{t("install.androidOneTap")}</p>
        <button
          type="button"
          onClick={async () => {
            await promptInstall();
            close();
          }}
          className="w-full py-2.5 rounded-lg text-sm font-medium bg-foreground text-background hover:opacity-90 transition"
        >
          {t("install.button")}
        </button>
      </div>
    );
  } else {
    body = (
      <ol className="space-y-3 list-decimal pl-5">
        <li>
          {t("install.android1")}{" "}
          <Key>
            <EllipsisVertical size={14} />
          </Key>
        </li>
        <li>
          {t("install.choose")}{" "}
          <Key>
            <span className="text-xs">{androidInstallLabel(lang)}</span>
          </Key>
        </li>
        <li>{t("install.android3")}</li>
      </ol>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-background text-foreground p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="install-title" className="text-lg font-semibold tracking-tight">
            {t("notif.install.title")}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("common.close")}
            className="p-1 -m-1 rounded-md text-zinc-400 hover:text-foreground transition"
          >
            <X size={18} />
          </button>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("notif.install.body")}</p>
        <div className="text-sm leading-relaxed">{body}</div>
      </div>
    </div>
  );
}
