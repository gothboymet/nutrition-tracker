"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { TKey } from "@/lib/i18n/dictionaries";
import { AppNotification, useNotifications } from "./NotificationsProvider";

const TEXT: Record<AppNotification["kind"], { title: TKey; body: TKey; action: TKey }> = {
  install: { title: "notif.install.title", body: "notif.install.body", action: "notif.install.action" },
  "meas-start": { title: "notif.measStart.title", body: "notif.measStart.body", action: "notif.meas.action" },
  "meas-update": { title: "notif.measUpdate.title", body: "notif.measUpdate.body", action: "notif.meas.action" },
};

export default function NotificationBell() {
  const { t } = useI18n();
  const { items, unread, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close when tapping outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const toggle = () => {
    if (!open) markAllRead();
    setOpen((v) => !v);
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={t("notif.title")}
        title={t("notif.title")}
        aria-expanded={open}
        className="relative p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
      >
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-background" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-background shadow-lg overflow-hidden">
          <div className="px-4 py-2.5 text-sm font-medium border-b border-zinc-200 dark:border-zinc-800">
            {t("notif.title")}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-center text-zinc-500 dark:text-zinc-400">
              {t("notif.empty")}
            </p>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {items.map((n) => (
                <NotificationRow key={n.id} n={n} onAction={() => setOpen(false)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function NotificationRow({ n, onAction }: { n: AppNotification; onAction: () => void }) {
  const { t } = useI18n();
  const { dismiss, setInstallOpen } = useNotifications();
  const [expanded, setExpanded] = useState(false);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; swiping: boolean } | null>(null);
  const text = TEXT[n.kind];

  // Swipe left to remove (touch); the ✕ button does the same with a mouse.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    start.current = { x: e.clientX, y: e.clientY, swiping: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const moveX = e.clientX - s.x;
    if (!s.swiping && Math.abs(moveX) > 10 && Math.abs(moveX) > Math.abs(e.clientY - s.y)) s.swiping = true;
    if (s.swiping) setDx(Math.min(0, moveX));
  };
  const onPointerUp = () => {
    const swiped = start.current?.swiping;
    start.current = null;
    if (swiped && dx < -80) dismiss(n.id);
    else setDx(0);
  };

  const action =
    n.kind === "install" ? (
      <button
        type="button"
        onClick={() => {
          onAction();
          setInstallOpen(true);
        }}
        className="text-sm font-medium underline underline-offset-2"
      >
        {t(text.action)}
      </button>
    ) : (
      <Link href="/profile#measurements" onClick={onAction} className="text-sm font-medium underline underline-offset-2">
        {t(text.action)}
      </Link>
    );

  return (
    <li
      className="relative touch-pan-y select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="flex items-start gap-2 px-4 py-3 bg-background transition-transform"
        style={{ transform: `translateX(${dx}px)`, transitionDuration: start.current?.swiping ? "0ms" : "150ms" }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex-1 min-w-0 text-left"
        >
          <div className="text-sm font-medium">{t(text.title)}</div>
          {expanded && (
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">{t(text.body)}</p>
          )}
        </button>
        <button
          type="button"
          onClick={() => dismiss(n.id)}
          aria-label={t("notif.remove")}
          title={t("notif.remove")}
          className="shrink-0 p-1 -m-1 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
        >
          <X size={14} />
        </button>
      </div>
      {expanded && <div className="px-4 pb-3 -mt-1">{action}</div>}
    </li>
  );
}
