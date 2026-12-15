import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectionView } from "@/features/collection/components/collection-view";
import { getCollection } from "@/features/collection/service";
import { COLLECTION_ENABLED } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Mi colección", "My collection") };
}

/** Puede refrescar hasta 24 precios en TCGdex en una visita. */
export const maxDuration = 30;

export default async function CollectionPage() {
  if (!COLLECTION_ENABLED) notFound();
  await getI18n(); // idioma listo para los servicios
  const user = await requireUser();
  return <CollectionView rows={await getCollection(user.id)} />;
}
