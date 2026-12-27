import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { AssetScreen } from "@/features/investments/components/asset-screen";
import { listPayments } from "@/features/investments/dividends/service";
import { getAssetDetail } from "@/features/investments/service";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Inversión", "Investment") };
}
/** Cotizaciones en frío y las Server Actions de la ficha (precio histórico, cambio, splits) pueden tardar. */
export const maxDuration = 30;

export default async function AssetPage({ params }: PageProps<"/app/inversiones/[assetId]">) {
  const user = await requireUser();
  await getI18n(); // fija el idioma para los textos de los servicios
  const { assetId } = await params;
  const { baseCurrency } = await getUserSettings(user.id);
  const [detail, payments, accounts] = await Promise.all([getAssetDetail(user.id, assetId, baseCurrency), listPayments(user.id, baseCurrency, assetId), listAccounts(user.id)]);
  if (!detail) notFound();
  return (
    <AssetScreen
      asset={detail.asset}
      position={detail.position}
      operations={detail.operations}
      payments={payments}
      accounts={accounts.map(toAccountOption)}
      baseCurrency={detail.baseCurrency}
    />
  );
}
