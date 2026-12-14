import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectionView } from "@/features/collection/components/collection-view";
import { getCollection } from "@/features/collection/service";
import { COLLECTION_ENABLED } from "@/lib/site";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mi colección" };

/** Puede refrescar hasta 24 precios en TCGdex en una visita. */
export const maxDuration = 30;

export default async function CollectionPage() {
  if (!COLLECTION_ENABLED) notFound();
  const user = await requireUser();
  return <CollectionView rows={await getCollection(user.id)} />;
}
