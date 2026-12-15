import type { Metadata } from "next";
import { BudgetsView } from "@/features/transactions/components/budgets-view";
import { firstParam, isMonthKey, monthRange } from "@/features/transactions/period";
import {
  getBudgetsWithProgress,
  getCategoryBreakdown,
  getUserCategories,
  loadMovementsData,
} from "@/features/transactions/queries";
import { monthKey, todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Presupuestos", "Budgets") };
}

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  // Antes de los servicios: ordenan los presupuestos por el nombre en el idioma activo.
  await getI18n();
  const sp = await searchParams;
  const currentMonth = monthKey(todayISO());
  const requested = firstParam(sp.mes);
  const month = isMonthKey(requested) && requested <= currentMonth ? requested : currentMonth;

  // Una sola carga por petición (ajustes + movimientos, categorías y presupuestos: 4 órdenes).
  const [{ baseCurrency }, data] = await Promise.all([getUserSettings(user.id), loadMovementsData(user.id)]);
  const [categories, budgets, breakdown] = await Promise.all([
    getUserCategories(user.id, data),
    getBudgetsWithProgress(user.id, month, baseCurrency, data),
    getCategoryBreakdown(user.id, monthRange(month), "expense", baseCurrency, data),
  ]);

  return (
    <BudgetsView
      month={month}
      currentMonth={currentMonth}
      baseCurrency={baseCurrency}
      categories={categories}
      budgets={budgets.map((b) => ({
        id: b.budget.id,
        categoryId: b.budget.categoryId,
        limitCents: b.limitCents,
        spentCents: b.spentCents,
        ratio: b.ratio,
      }))}
      spentByCategory={Object.fromEntries(breakdown.map((b) => [b.categoryId, b.totalCents]))}
      approximate={budgets.some((b) => b.approximate)}
    />
  );
}
