import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AssetScreen } from "@/features/investments/components/asset-screen";
import { getAssetDetail } from "@/features/investments/service";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Inversión" };
/** Cotizaciones en frío y las Server Actions de la ficha (precio histórico, cambio, splits) pueden tardar. */
export const maxDuration = 30;

export default async function AssetPage({ params }: PageProps<"/app/inversiones/[assetId]">) {
  const user = await requireUser();
  const { assetId } = await params;
  const { baseCurrency } = await getUserSettings(user.id);
  const detail = await getAssetDetail(user.id, assetId, baseCurrency);
  if (!detail) notFound();
  return (
    <AssetScreen
      asset={detail.asset}
      position={detail.position}
      operations={detail.operations}
      baseCurrency={detail.baseCurrency}
    />
  );
}
