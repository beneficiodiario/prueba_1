import type { Metadata } from "next";
import { Suspense } from "react";
import { getWallets } from "@/features/wallets/service";
import { WalletsScreen } from "@/features/wallets/wallets-screen";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Carteras", "Wallets") };
}

/** Wallets en modo solo lectura: se pinta lo guardado y la pantalla refresca en segundo plano. */
export default async function WalletsPage() {
  const user = await requireUser();
  await getI18n(); // fija el idioma para los textos de los servicios
  const { baseCurrency } = await getUserSettings(user.id);
  const overview = await getWallets(user.id, baseCurrency);
  return (
    <Suspense>
      <WalletsScreen initial={overview} />
    </Suspense>
  );
}
