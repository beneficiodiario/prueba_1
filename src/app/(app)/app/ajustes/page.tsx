import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { PageHeader } from "@/components/ui";
import { getSecurityOverview } from "@/features/settings/account-data";
import { isAiOcrAvailable } from "@/features/settings/ai";
import { NotificationsSection } from "@/features/notifications/components/notifications-section";
import { isPushAdmin, pushChannels, pushEnabled } from "@/features/notifications/config";
import { accountTagOf } from "@/features/notifications/devices";
import { getPlanAccess } from "@/features/plans/access";
import { PlanSection } from "@/features/plans/components/plan-section";
import { AiSection } from "@/features/settings/ai-section";
import { DataSection } from "@/features/settings/data-section";
import { InstallSection } from "@/features/settings/install-section";
import { LegalSection } from "@/features/settings/legal-section";
import { PreferencesSection } from "@/features/settings/preferences-section";
import { ProfileSection } from "@/features/settings/profile-section";
import { SecuritySection } from "@/features/settings/security-section";
import { appVersion } from "@/features/settings/version";
import { tables } from "@/lib/db";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Ajustes", "Settings") };
}

export default async function SettingsPage() {
  const { t } = await getI18n();
  const user = await requireUser();
  const push = pushEnabled();
  const [settings, security, access, pushDevices] = await Promise.all([
    getUserSettings(user.id),
    getSecurityOverview(user.id),
    getPlanAccess(user),
    push ? tables.pushDevices.all(user.id) : [],
  ]);
  const aiAvailable = isAiOcrAvailable();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader title={t("Ajustes", "Settings")} subtitle={t("Tu cuenta, tus preferencias y tus datos.", "Your account, your preferences and your data.")} />
      <div className="flex flex-col gap-9">
        <ProfileSection name={user.name} email={user.email} image={user.image} methods={security.methods} />
        <PlanSection plan={access.plan} until={access.until} />
        <PreferencesSection baseCurrency={settings.baseCurrency} />
        {push && (
          <NotificationsSection
            channels={pushChannels()}
            devices={pushDevices.map((d) => d.id)}
            muted={settings.mutedNotifications ?? []}
            account={accountTagOf(user.id)}
            isAdmin={isPushAdmin(user)}
            investorHint={access.plan === "investor" ? t("Alertas de precio, reparto desviado, plazo del modelo 721 y fin del plan.", "Price alerts, allocation drift, the Modelo 721 deadline and the end of your plan.") : null}
          />
        )}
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
