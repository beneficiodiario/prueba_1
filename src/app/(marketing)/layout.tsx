import { VeloraIntro } from "@/components/brand/velora-intro";
import { PublicShell } from "@/components/marketing/public-shell";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <VeloraIntro />
      <PublicShell>{children}</PublicShell>
    </>
  );
}
