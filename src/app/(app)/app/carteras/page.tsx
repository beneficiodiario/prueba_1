import type { Metadata } from "next";
import { Suspense } from "react";
import { getWallets } from "@/features/wallets/service";
import { WalletsScreen } from "@/features/wallets/wallets-screen";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Carteras" };

/** Wallets en modo solo lectura: se pinta lo guardado y la pantalla refresca en segundo plano. */
export default async function WalletsPage() {
  const user = await requireUser();
  const { baseCurrency } = await getUserSettings(user.id);
  const overview = await getWallets(user.id, baseCurrency);
  return (
    <Suspense>
      <WalletsScreen initial={overview} />
    </Suspense>
  );
}
