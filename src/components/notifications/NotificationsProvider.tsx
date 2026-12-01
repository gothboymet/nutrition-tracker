"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getDevice, DeviceInfo, local } from "@/lib/device";

// Notifications are worked out on the device from a few simple rules.
// What was read or removed is remembered only on this device.

export type NotificationKind = "install" | "meas-start" | "meas-update";

export type AppNotification = { id: string; kind: NotificationKind };

type Ctx = {
  device: DeviceInfo | null;
  items: AppNotification[];
  unread: number;
  markAllRead: () => void;
  dismiss: (id: string) => void;
  installOpen: boolean;
  setInstallOpen: (open: boolean) => void;
};

const NotificationsContext = createContext<Ctx | null>(null);

const DISMISSED = "nt:notif:dismissed";
const READ = "nt:notif:read";
const START_AFTER_DAYS = 7; // suggest measurements after a week of use
const UPDATE_AFTER_DAYS = 28;

const daysSince = (iso: string) =>
  Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export default function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [measItem, setMeasItem] = useState<AppNotification | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [installOpen, setInstallOpen] = useState(false);

  useEffect(() => {
    setDevice(getDevice());
    setDismissed(local.get<string[]>(DISMISSED, []));
    setRead(local.get<string[]>(READ, []));
  }, []);

  // One small request: the date of the newest measurement.
  const checkMeasurements = useCallback(async () => {
    const { data: session } = await supabase.auth.getSession();
    const user = session.session?.user;
    if (!user) return;
    const { data } = await supabase
      .from("measurement_sessions")
      .select("date")
      .eq("user_id", user.id)
      .order("date", { ascending: false })
      .limit(1);
    const last = data?.[0]?.date as string | undefined;
    if (!last) {
      setMeasItem(
        user.created_at && daysSince(user.created_at) >= START_AFTER_DAYS
          ? { id: "meas-start", kind: "meas-start" }
          : null
      );
    } else {
      setMeasItem(
        daysSince(last) >= UPDATE_AFTER_DAYS
          ? { id: `meas-update:${last}`, kind: "meas-update" }
          : null
      );
    }
  }, []);

  useEffect(() => {
    checkMeasurements();
    const again = () => checkMeasurements();
    window.addEventListener("nt:measurements-changed", again);
    return () => window.removeEventListener("nt:measurements-changed", again);
  }, [checkMeasurements]);

  const items = useMemo(() => {
    const list: AppNotification[] = [];
    if (device && device.platform !== "desktop" && !device.installed) {
      list.push({ id: "install", kind: "install" });
    }
    if (measItem) list.push(measItem);
    return list.filter((n) => !dismissed.includes(n.id));
  }, [device, measItem, dismissed]);

  const unread = items.filter((n) => !read.includes(n.id)).length;

  const markAllRead = useCallback(() => {
    setRead((prev) => {
      const next = Array.from(new Set([...prev, ...items.map((n) => n.id)])).slice(-50);
      local.set(READ, next);
      return next;
    });
  }, [items]);

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      const next = Array.from(new Set([...prev, id])).slice(-50);
      local.set(DISMISSED, next);
      return next;
    });
  }, []);

  return (
    <NotificationsContext.Provider
      value={{ device, items, unread, markAllRead, dismiss, installOpen, setInstallOpen }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}
