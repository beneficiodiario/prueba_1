import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { getSecurityOverview } from "@/features/settings/account-data";
import { isAiOcrAvailable } from "@/features/settings/ai";
import { AiSection } from "@/features/settings/ai-section";
import { DataSection } from "@/features/settings/data-section";
import { InstallSection } from "@/features/settings/install-section";
import { LegalSection } from "@/features/settings/legal-section";
import { PreferencesSection } from "@/features/settings/preferences-section";
import { ProfileSection } from "@/features/settings/profile-section";
import { SecuritySection } from "@/features/settings/security-section";
import { appVersion } from "@/features/settings/version";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Ajustes" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [settings, security] = await Promise.all([getUserSettings(user.id), getSecurityOverview(user.id)]);
  const aiAvailable = isAiOcrAvailable();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader title="Ajustes" subtitle="Tu cuenta, tus preferencias y tus datos." />
      <div className="flex flex-col gap-9">
        <ProfileSection name={user.name} email={user.email} image={user.image} methods={security.methods} />
        <PreferencesSection baseCurrency={settings.baseCurrency} />
        <InstallSection />
        <AiSection available={aiAvailable} consent={settings.aiOcrConsent} />
        <SecuritySection hasPassword={security.hasPassword} codeLogin={security.codeLogin} sessions={security.sessions} />
        <DataSection
          email={user.email}
          hasPassword={security.hasPassword}
          sessionFresh={security.sessionFresh}
          codeLogin={security.codeLogin}
          demo={security.demo}
        />
        <LegalSection version={appVersion} />
      </div>
    </div>
  );
}
