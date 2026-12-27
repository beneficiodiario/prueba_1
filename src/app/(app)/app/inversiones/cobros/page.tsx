import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { IncomeScreen } from "@/features/investments/dividends/components/income-screen";
import { listPayingAssets, listPayments } from "@/features/investments/dividends/service";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Dividendos e intereses", "Dividends and interest") };
}
/** Las Server Actions de esta pantalla piden el cambio del día del cobro, que puede tardar. */
export const maxDuration = 30;

export default async function IncomePage({ searchParams }: PageProps<"/app/inversiones/cobros">) {
  const user = await requireUser();
  await getI18n(); // fija el idioma para los textos de los servicios
  const [{ baseCurrency }, { nuevo }] = await Promise.all([getUserSettings(user.id), searchParams]);
  const [payments, assets, accounts] = await Promise.all([listPayments(user.id, baseCurrency), listPayingAssets(user.id), listAccounts(user.id)]);
  return <IncomeScreen payments={payments} assets={assets} accounts={accounts.map(toAccountOption)} baseCurrency={baseCurrency} openAdd={nuevo === "1"} />;
}
