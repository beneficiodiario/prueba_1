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
import { getUserSettings } from "@/server/settings";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Presupuestos" };

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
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
