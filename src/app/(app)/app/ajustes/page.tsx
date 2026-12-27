import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { PageHeader } from "@/components/ui";
import { AssistantsSettingsSection } from "@/features/assistants/components/assistants-settings-section";
import { ConnectionsSettingsSection } from "@/features/connections/components/connections-settings-section";
import { DeviceSection } from "@/features/device/components/device-section";
import { getSecurityOverview } from "@/features/settings/account-data";
import { isAiOcrAvailable } from "@/features/settings/ai";
import { NotificationsSection } from "@/features/notifications/components/notifications-section";
import { isPushAdmin, pushChannels, pushEnabled } from "@/features/notifications/config";
import { accountTagOf } from "@/features/notifications/devices";
import { getPlanAccess, plansOnSale } from "@/features/plans/access";
import { PlanSection } from "@/features/plans/components/plan-section";
import { RulesSettingsSection } from "@/features/rules/components/rules-settings-section";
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
        <ProfileSection name={user.name} email={user.email} methods={security.methods} />
        <PlanSection plan={access.plan} until={access.until} onSale={plansOnSale()} from="ajustes" />
        <PreferencesSection baseCurrency={settings.baseCurrency} />
        <RulesSettingsSection />
        <ConnectionsSettingsSection />
        {push && (
          <NotificationsSection
            channels={pushChannels()}
            devices={pushDevices.map((d) => d.id)}
            account={accountTagOf(user.id)}
            isAdmin={isPushAdmin(user)}
          />
        )}
        <DeviceSection account={accountTagOf(user.id)} />
        <InstallSection />
        <AssistantsSettingsSection />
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
