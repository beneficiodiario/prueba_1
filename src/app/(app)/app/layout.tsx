import { Suspense } from "react";
import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { PhoneSync } from "@/features/captures/components/phone-sync";
import { DeviceSync } from "@/features/device/components/device-sync";
import { PushSync } from "@/features/notifications/components/push-sync";
import { pushChannels, pushEnabled } from "@/features/notifications/config";
import { accountTagOf } from "@/features/notifications/devices";
import { DEFAULT_FRAME } from "@/features/profile/catalog";
import { getHeaderProfile } from "@/features/profile/server/service";
import type { HeaderProfile } from "@/features/profile/types";
import { RecurringCatchUp } from "@/features/recurring/components/catch-up";
import { requireUser } from "@/server/session";

export const metadata: Metadata = {
  // La zona privada no se indexa.
  robots: { index: false, follow: false },
};

/** Marco y versión de la foto para la cabecera (una sola orden). Si falla, la app se pinta igual. */
async function headerProfile(userId: string): Promise<HeaderProfile> {
  try {
    return await getHeaderProfile(userId);
  } catch {
    return { frameId: DEFAULT_FRAME, avatarVersion: null };
  }
}

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const user = await requireUser();
  const header = await headerProfile(user.id);
  return (
    <AppShell user={{ name: user.name, email: user.email, image: user.image }} profile={header}>
      <Suspense fallback={null}>
        <RecurringCatchUp userId={user.id} />
      </Suspense>
      <DeviceSync account={accountTagOf(user.id)} />
      {pushEnabled() && <PushSync account={accountTagOf(user.id)} channels={pushChannels()} />}
      <PhoneSync account={accountTagOf(user.id)} />
      {children}
    </AppShell>
  );
}
