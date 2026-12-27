import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConnectionsView } from "@/features/connections/components/connections-view";
import { listConnections } from "@/features/connections/server/service";
import { connectionsEnabled } from "@/features/connections/server/vault";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

/** Cada paso de una lectura dura hasta 20 s, y el último además busca cotizaciones y apunta. */
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Conexiones", "Connections") };
}

export default async function ConnectionsPage() {
  if (!connectionsEnabled()) notFound();
  const user = await requireUser();
  return <ConnectionsView connections={await listConnections(user.id)} />;
}
