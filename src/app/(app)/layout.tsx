import Header from "@/components/ui/Header";
import TermsGate from "@/components/TermsGate";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <Header />
      <TermsGate />
      {/* Room for the bottom tab bar on phones. */}
      <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0">{children}</div>
    </>
  );
}
