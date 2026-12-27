import "server-only";
import { NO_TAG } from "@/features/rules/types";
import { accountFilterOf, categoryFilterOf, inAccount, NO_ACCOUNT, tagFilterOf, withTag, type MovementsParams } from "@/features/transactions/filters";
import { computeCashflowSummary, createFxConverter } from "@/features/transactions/queries";
import { categoryName, mergeCategories } from "@/lib/categories";
import { periodRange, todayISO, type ISODate } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { site } from "@/lib/site";
import { filterTransactions } from "@/server/transactions";
import { bookContext, type BookData, type Period, type SheetDef } from "./sheet";
import { SHEETS } from "./sheets";
import { movements } from "./sheets/money";
import { loadBookData, loadMovementsData } from "./source";
import { buildSummary, type SummaryInput } from "./summary";
import { writeWorkbook } from "./workbook";

/**
 * Monta el Excel. Se genera en el servidor: con 20.000 movimientos tarda alrededor de un segundo y ocupa 1 MB, y así
 * ninguna pantalla carga la librería. Impórtalo con `import()` para que solo se cargue al exportar.
 */

interface BookOptions {
  i18n: I18n;
  now?: Date;
}

const EVERYTHING = periodRange("all");

async function build(
  data: BookData,
  sheets: readonly SheetDef[],
  period: Period | null,
  today: ISODate,
  { i18n, now = new Date() }: BookOptions,
  extra: Pick<SummaryInput, "title" | "filters">,
): Promise<Uint8Array<ArrayBuffer>> {
  const ctx = bookContext(data, { i18n, today, period });
  const built = sheets.flatMap((def) => {
    const sheet = def.build(ctx);
    return sheet ? [{ def, data: sheet }] : [];
  });
  const range = period ?? EVERYTHING;
  const summary = buildSummary(ctx, {
    ...extra,
    generatedAt: now,
    transactions: filterTransactions(data.transactions, range),
    total: await computeCashflowSummary(data.transactions, range, createFxConverter(data.baseCurrency)),
    sheets: built,
  });
  return writeWorkbook([summary, ...built.map((sheet) => sheet.data)], { title: extra.title, author: site.name, createdAt: now });
}

/** Todos los datos de la persona. El periodo recorta lo que tiene fecha; lo demás sale entero. */
export async function buildFullWorkbook(userId: string, period: Period | null, options: BookOptions): Promise<Uint8Array<ArrayBuffer>> {
  const today = todayISO();
  const data = await loadBookData(userId, today);
  return build(data, SHEETS, period, today, options, { title: options.i18n.t(`Tus datos de ${site.name}`, `Your ${site.name} data`) });
}

/** Solo los movimientos que se ven en su pantalla con esos filtros: todos, no solo los que ya ha cargado. */
export async function buildMovementsWorkbook(userId: string, params: MovementsParams, options: BookOptions): Promise<Uint8Array<ArrayBuffer>> {
  const { t, lang } = options.i18n;
  const data = await loadMovementsData(userId);
  const account = accountFilterOf(params.rawAccount, data.accounts);
  const tag = tagFilterOf(params.rawTag, data.tags);
  const category = categoryFilterOf(params.rawCategory, params.kind, mergeCategories([...data.categories]));
  const { from, to, slug } = params.period;
  const transactions = filterTransactions(withTag(inAccount(data.transactions, account), tag), { kind: params.kind, categoryId: category?.id, search: params.q });

  const filters: [string, string][] = [];
  if (params.kind) filters.push([t("Tipo", "Type"), params.kind === "income" ? t("Solo ingresos", "Income only") : t("Solo gastos", "Expenses only")]);
  if (category) filters.push([t("Categoría", "Category"), categoryName(category, lang)]);
  if (account) filters.push([t("Cuenta", "Account"), account === NO_ACCOUNT ? t("Sin cuenta", "No account") : (data.accounts.find((a) => a.id === account)?.name ?? "")]);
  if (tag) filters.push([t("Etiqueta", "Tag"), tag === NO_TAG ? t("Sin etiquetas", "No tags") : (data.tags.find((other) => other.id === tag)?.name ?? "")]);
  if (params.q) filters.push([t("Buscando", "Search"), params.q]);

  return build({ ...data, transactions }, [movements], slug === "todo" ? null : { from, to }, todayISO(), options, {
    title: t(`Tus movimientos de ${site.name}`, `Your ${site.name} transactions`),
    filters,
  });
}
