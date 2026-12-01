import Header from "@/components/ui/Header";
import TermsGate from "@/components/TermsGate";
import NotificationsProvider from "@/components/notifications/NotificationsProvider";
import { InstallBanner, InstallSheet } from "@/components/notifications/InstallHelp";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <NotificationsProvider>
      {/* iPhone: solid strip behind the status bar so content scrolls under it cleanly. */}
      <div
        aria-hidden
        className="fixed top-0 inset-x-0 z-50 bg-background pointer-events-none"
        style={{ height: "env(safe-area-inset-top)" }}
      />
      <Header />
      <TermsGate />
      <InstallSheet />
      {/* Room for the bottom tab bar on phones. */}
      <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0">
        <InstallBanner />
        {children}
      </div>
    </NotificationsProvider>
  );
}
