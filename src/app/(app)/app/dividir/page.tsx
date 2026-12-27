import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { SplitsView } from "@/features/splits/components/splits-view";
import { PAYER_NAME_MAX, summarizeSplits, toSplitView } from "@/features/splits/calc";
import { listSplits } from "@/features/splits/service";
import { createFxConverter, getUserCategories } from "@/features/transactions/queries";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Dividir gastos", "Split bills") };
}

export default async function SplitsPage() {
  const user = await requireUser();
  // Antes de los servicios: ordenan por nombre según el idioma activo.
  await getI18n();
  const [splits, categories, accounts, settings] = await Promise.all([
    listSplits(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    getUserSettings(user.id),
  ]);
  const fx = createFxConverter(settings.baseCurrency);
  const totals = await summarizeSplits(splits, fx.convert);
  return (
    <SplitsView
      splits={splits.map((s) => toSplitView(s))}
      totals={{ ...totals, approximate: fx.approximate }}
      categories={categories.filter((c) => c.kind === "expense")}
      accounts={accounts.map(toAccountOption)}
      currency={settings.baseCurrency}
      today={todayISO()}
      // Solo el nombre de pila: lo verá quien reciba el enlace, y quien quiera más lo escribe.
      payerName={user.name.trim().split(/\s+/)[0].slice(0, PAYER_NAME_MAX)}
    />
  );
}
