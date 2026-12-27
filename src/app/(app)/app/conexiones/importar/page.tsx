import type { Metadata } from "next";
import { BrokerImportView } from "@/features/connections/components/broker-import-view";
import { getLastBrokerImport } from "@/features/connections/server/import";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

/** Buscar cada valor del archivo y su cambio de divisa puede tardar. */
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Importar operaciones", "Import transactions") };
}

export default async function ImportBrokerPage() {
  const user = await requireUser();
  return <BrokerImportView lastImport={await getLastBrokerImport(user.id)} />;
}
