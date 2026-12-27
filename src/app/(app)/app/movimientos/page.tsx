import { Suspense } from "react";
import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { PendingPayments } from "@/features/captures/components/pending-payments";
import { toTagOption } from "@/features/rules/types";
import { MovementsView, type InitialSheet, type KindFilter } from "@/features/transactions/components/movements-view";
import { firstParam, resolvePeriod } from "@/features/transactions/period";
import { loadMovementsPage } from "@/features/transactions/page-data";
import { toTransactionDTO } from "@/features/transactions/types";
import { monthKey, todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Movimientos", "Transactions") };
}

const PAGE_SIZE = 50;
const MAX_PAGES = 20; // listTransactions devuelve como mucho 1000 filas

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { lang } = await getI18n();
  const sp = await searchParams;
  const today = todayISO();
  const period = resolvePeriod({ periodo: firstParam(sp.periodo), mes: firstParam(sp.mes) }, today, lang);

  const tipo = firstParam(sp.tipo);
  const kindFilter: KindFilter = tipo === "gastos" || tipo === "ingresos" ? tipo : "todos";
  const kind = kindFilter === "gastos" ? "expense" : kindFilter === "ingresos" ? "income" : undefined;
  const q = (firstParam(sp.q) ?? "").trim().slice(0, 80);
  const pageParam = Number.parseInt(firstParam(sp.pagina) ?? "1", 10);
  const page = Number.isFinite(pageParam) ? Math.min(Math.max(pageParam, 1), MAX_PAGES) : 1;

  const nuevo = firstParam(sp.nuevo);
  const editar = firstParam(sp.editar);

  // Una sola carga por petición (7 órdenes).
  const {
    baseCurrency,
    accounts,
    accountFilter,
    tags,
    tagFilter,
    tagTotals,
    rules,
    categories,
    category,
    summary,
    breakdown,
    rows,
    total,
    budgets,
    editing,
    dayTotals,
    hasAny,
    latestDate,
  } = await loadMovementsPage(user.id, {
    today,
    period,
    kind,
    rawCategory: firstParam(sp.categoria) ?? null,
    rawAccount: firstParam(sp.cuenta) ?? null,
    rawTag: firstParam(sp.etiqueta) ?? null,
    q,
    limit: PAGE_SIZE * page,
    editar,
  });
  const transactions = rows.map(toTransactionDTO);

  let initialSheet: InitialSheet = null;
  let sheetKey: string | null = null;
  if (editing) {
    initialSheet = { mode: "edit", transaction: toTransactionDTO(editing) };
    sheetKey = `editar:${editing.id}`;
  } else if (nuevo === "gasto" || nuevo === "ingreso") {
    initialSheet = { mode: "new", kind: nuevo === "ingreso" ? "income" : "expense" };
    sheetKey = `nuevo:${nuevo}`;
  }

  return (
    <MovementsView
      notice={
        <Suspense fallback={null}>
          <PendingPayments userId={user.id} />
        </Suspense>
      }
      baseCurrency={baseCurrency}
      categories={categories}
      accounts={accounts.map(toAccountOption)}
      tags={tags.map(toTagOption)}
      tagTotals={tagTotals}
      rules={rules}
      today={today}
      currentMonth={monthKey(today)}
      period={period}
      summary={summary}
      breakdown={breakdown}
      budgets={{
        count: budgets.length,
        spentCents: budgets.reduce((s, b) => s + b.spentCents, 0),
        limitCents: budgets.reduce((s, b) => s + b.limitCents, 0),
        overCount: budgets.filter((b) => b.ratio > 1).length,
      }}
      transactions={transactions}
      dayTotals={dayTotals}
      total={total}
      hasAny={hasAny}
      latestDate={latestDate}
      filters={{ kind: kindFilter, categoryId: category?.id ?? null, accountId: accountFilter, tagId: tagFilter, q }}
      page={page}
      pageSize={PAGE_SIZE}
      maxPages={MAX_PAGES}
      initialSheet={initialSheet}
      sheetKey={sheetKey}
    />
  );
}
