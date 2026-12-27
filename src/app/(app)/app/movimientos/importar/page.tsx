import type { Metadata } from "next";
import { ImportView } from "@/features/transactions/import/components/import-view";
import { loadImportPage } from "@/features/transactions/import/service";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

/** Guardar o deshacer una importación grande tarda más que un movimiento suelto. */
export const maxDuration = 30;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Importar movimientos", "Import transactions") };
}

export default async function ImportPage() {
  const user = await requireUser();
  return <ImportView {...await loadImportPage(user.id)} today={todayISO()} />;
}
