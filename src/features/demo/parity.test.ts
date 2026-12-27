import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { CHART_COLORS } from "@/components/charts/palette";
import type { ServerAction } from "@/components/host/host";
import { createTransferAction, deleteTransferAction } from "@/features/accounts/actions";
import { settleDebtAction, undoSettlementAction } from "@/features/accounts/sharing-actions";
import type { AccountScreenProps } from "@/features/accounts/components/account-screen";
import * as goals from "@/features/goals/actions";
import { GOAL_ICONS } from "@/features/goals/icons";
import type { Portfolio } from "@/features/investments/types";
import { buildSampleBook, samplePriceOn, type SampleBook } from "@/features/onboarding/sample-book";
import { summarizeSample } from "@/features/onboarding/sample";
import { deleteValuationAction, saveValuationAction } from "@/features/property/actions";
import * as recurring from "@/features/recurring/actions";
import type { Suggestion } from "@/features/recurring/detect";
import { createTagAction, tagTransactionsAction } from "@/features/rules/actions";
import * as splits from "@/features/splits/actions";
import { createTransactionAction, deleteTransactionAction, restoreTransactionAction, updateTransactionAction } from "@/features/transactions/actions";
import { addDays, addMonths, todayISO } from "@/lib/dates";
import { i18nFor } from "@/lib/i18n";
import type { ActionResult } from "@/lib/result";
import type { AssetRef, MarketDataRequest } from "@/server/market";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { accountProps, accountsProps } from "./screens/accounts";
import { agendaProps } from "./screens/agenda";
import { goalProps, goalsProps } from "./screens/goals";
import { assetProps, incomeProps, portfolioProps } from "./screens/investments";
import { propertiesProps, propertyProps } from "./screens/properties";
import { recurringProps, suggestionsFor } from "./screens/recurring";
import { splitsProps } from "./screens/splits";
import { movementsProps } from "./screens/transactions";
import { createDemoStore } from "./store";

/**
 * La demo hace en la página lo que la aplicación en el servidor. Aquí se guardan las mismas filas en la base
 * de datos de prueba, se hace lo mismo en los dos sitios con las acciones de verdad y se compara lo que recibe
 * cada pantalla: si una regla cambia en un servicio y no en la demo, falla.
 */

const world = vi.hoisted(() => ({ userId: "", prices: new Map<string, (date: string) => number>() }));

vi.mock("@/server/session", () => {
  const user = async () => ({ id: world.userId, name: "Persona de prueba", email: "x@example.test", image: null, emailVerified: true });
  return { requireUser: user, getCurrentUser: user };
});
/** El huso sale de la petición, y aquí no hay ninguna. */
vi.mock("@/features/daily/server/time-zone", () => ({ requestTimeZone: async () => "Europe/Madrid" }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
/** El mercado, con los precios inventados de los datos de ejemplo. */
vi.mock("@/server/market", async () => {
  const { fxKey, refKey, seriesKey } = await import("@/server/market/types");
  const { addDays: plus, todayISO: today } = await import("@/lib/dates");
  const quote = (ref: AssetRef) => {
    const at = world.prices.get(ref.providerId);
    return at ? { price: at(today()), currency: "EUR", change24h: at(today()) / at(plus(today(), -1)) - 1, asOf: Date.now() } : null;
  };
  const series = (ref: AssetRef) => {
    const at = world.prices.get(ref.providerId);
    return at ? { currency: "EUR", stale: false, points: Array.from({ length: 400 }, (_, i) => plus(today(), i - 399)).map((date) => ({ date, price: at(date) })) } : null;
  };
  return {
    fxKey,
    refKey,
    seriesKey,
    getFxRate: async () => 1,
    getMarketData: async (req: MarketDataRequest) => ({
      quotes: Object.fromEntries((req.quotes ?? []).map((ref) => [refKey(ref), quote(ref)])),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [fxKey(f.from, f.to, f.date), 1])),
      splits: {},
      series: Object.fromEntries((req.series ?? []).map((s) => [seriesKey(s.ref, s.range), series(s.ref)])),
    }),
  };
});

const pages = {
  movements: (await import("@/app/(app)/app/movimientos/page")).default,
  recurring: (await import("@/app/(app)/app/recurrentes/page")).default,
  agenda: (await import("@/app/(app)/app/agenda/page")).default,
  goals: (await import("@/app/(app)/app/objetivos/page")).default,
  goal: (await import("@/app/(app)/app/objetivos/[id]/page")).default,
  accounts: (await import("@/app/(app)/app/cuentas/page")).default,
  account: (await import("@/app/(app)/app/cuentas/[id]/page")).default,
  portfolio: (await import("@/app/(app)/app/inversiones/page")).default,
  asset: (await import("@/app/(app)/app/inversiones/[assetId]/page")).default,
  income: (await import("@/app/(app)/app/inversiones/cobros/page")).default,
  properties: (await import("@/app/(app)/app/inmuebles/page")).default,
  property: (await import("@/app/(app)/app/inmuebles/[id]/page")).default,
  splits: (await import("@/app/(app)/app/dividir/page")).default,
};

const START = Date.parse("2026-12-22T10:00:00Z");
const ZONE = "Europe/Madrid";

type Props = Record<string, unknown>;
type Search = Record<string, string>;
type Store = ReturnType<typeof createDemoStore>;
type Run = <Args extends unknown[], T>(action: ServerAction<Args, T>, ...args: Args) => Promise<ActionResult<T>>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  await setupTestDb();
});
afterEach(() => vi.useRealTimers());

async function seed(book: SampleBook): Promise<void> {
  const userId = await createTestUser();
  world.userId = userId;
  world.prices = new Map(book.assets.flatMap((a) => (book.prices[a.id] ? [[a.providerId, (date: string) => samplePriceOn(book.prices[a.id], date)] as const] : [])));
  const own = <T extends { userId: string }>(rows: readonly T[]) => rows.map((row) => ({ ...row, userId }));
  await Promise.all([
    tables.transactions.putMany(userId, own(book.transactions)),
    tables.transfers.putMany(userId, own(book.transfers)),
    tables.accounts.putMany(userId, own(book.accounts)),
    tables.accountMembers.putMany(userId, own(book.members)),
    tables.accountSplits.putMany(userId, own(book.accountSplits)),
    tables.tags.putMany(userId, own(book.tags)),
    tables.budgets.putMany(userId, own(book.budgets)),
    tables.recurring.putMany(userId, own(book.recurring)),
    tables.goals.putMany(userId, own(book.goals)),
    tables.properties.putMany(userId, own(book.properties)),
    tables.splits.putMany(userId, own(book.splits)),
    tables.assets.putMany(userId, own(book.assets)),
    tables.investmentOps.putMany(userId, own(book.ops)),
    tables.dividends.putMany(userId, own(book.payments)),
  ]);
}

// ───────────────────────── Comparar ─────────────────────────

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const INTERNAL = new Set(["userId", "updatedAt", "payerName"]);

/** Sin lo que no puede coincidir: de quién es la fila y los ids que se generan al crearla. */
function comparable(value: unknown): unknown {
  if (typeof value === "string") return value.replace(UUID, "<id>");
  // El último decimal de una división depende del orden de las sumas.
  if (typeof value === "number") return Number.isInteger(value) ? value : Number(value.toPrecision(10));
  if (Array.isArray(value)) return value.map(comparable);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => (INTERNAL.has(key) || item === undefined ? [] : [[key, comparable(item)]])));
}

const params = <T extends object>(values: T) => Promise.resolve(values);
const propsOf = (page: unknown): Props => (page as ReactElement<Props>).props;
const searches: Search[] = [
  {},
  { mes: addMonths("2026-12-01", -2).slice(0, 7) },
  { tipo: "gastos", categoria: "supermercado" },
  { cuenta: "casa", tipo: "gastos" },
  { etiqueta: "amigos", periodo: "90d" },
  { etiqueta: "ninguna", q: "cafe" },
  { cuenta: "no-existe", editar: "mes-cena" },
  { nuevo: "ingreso" },
];

/** Las inversiones solo se comparan en lo que no depende de cómo guarda los precios el servidor. */
const portfolioOf = ({ initial, income }: { initial: Portfolio; income: unknown }) => ({
  income,
  totals: initial.totals,
  byAsset: initial.byAsset,
  byKind: initial.byKind,
  positions: initial.positions.map((p) => ({ ...p, sparkline: null, priceAsOf: null, logoUrl: null })),
});

/** El cierre del mes y los pagos del móvil no están en la demo: sus accesos solo los pone la página de la aplicación. */
const movementsOf = ({ notice, reviewMonth, ...rest }: Props): Props => {
  expect(notice).toBeTruthy();
  // null si ese mes no hay nada que repasar.
  if (reviewMonth !== null) expect(reviewMonth).toMatch(/^\d{4}-\d{2}$/);
  return { ...rest, reviewMonth: null };
};

async function fromServer(ids: { goals: string[]; accounts: string[]; assets: string[]; properties: string[] }): Promise<Props> {
  const id = (value: string) => ({ params: params({ id: value }), searchParams: params({}) });
  const { suggestions, ...recurringPage } = propsOf(await pages.recurring());
  return {
    movements: await Promise.all(searches.map(async (search) => movementsOf(propsOf(await pages.movements({ searchParams: params(search) }))))),
    recurring: recurringPage,
    suggestions: await (suggestions as Promise<Suggestion[]>),
    agenda: await Promise.all(["2026-10", "2026-12", "2027-02"].map(async (mes) => propsOf(await pages.agenda({ searchParams: params({ mes, vista: "mes" }) })))),
    goals: propsOf(await pages.goals()),
    goal: await Promise.all(ids.goals.map(async (goal) => propsOf(await pages.goal(id(goal))))),
    accounts: propsOf(await pages.accounts()),
    account: await Promise.all(ids.accounts.map(async (account) => propsOf(await pages.account(id(account))))),
    portfolio: portfolioOf(propsOf(await pages.portfolio({ params: params({}), searchParams: params({}) })) as unknown as Parameters<typeof portfolioOf>[0]),
    asset: await Promise.all(ids.assets.map(async (assetId) => assetOf(propsOf(await pages.asset({ params: params({ assetId }), searchParams: params({}) }))))),
    income: propsOf(await pages.income({ params: params({}), searchParams: params({}) })),
    properties: propsOf(await pages.properties({ params: params({}), searchParams: params({}) })),
    property: await Promise.all(ids.properties.map(async (property) => propsOf(await pages.property(id(property))))),
    splits: propsOf(await pages.splits()),
  };
}

const assetOf = ({ position, ...rest }: Props): Props => ({ ...rest, position: { ...(position as object), sparkline: null, priceAsOf: null, logoUrl: null } });

function fromDemo(store: Store, ids: Parameters<typeof fromServer>[0]): Props {
  const { state } = store.get();
  const view = { ...i18nFor("es"), today: todayISO() };
  return {
    movements: searches.map((search) => movementsProps(state, view, new URLSearchParams(search))),
    recurring: recurringProps(state, view),
    suggestions: suggestionsFor(state, view),
    agenda: ["2026-10", "2026-12", "2027-02"].map((mes) => agendaProps(state, view, new URLSearchParams({ mes, vista: "mes" }))),
    goals: goalsProps(state, view),
    goal: ids.goals.map((goal) => goalProps(state, view, goal)),
    accounts: accountsProps(state, view),
    account: ids.accounts.map((account) => accountProps(state, view, account)),
    portfolio: portfolioOf(portfolioProps(state, view) as Parameters<typeof portfolioOf>[0]),
    asset: ids.assets.map((asset) => assetOf(assetProps(state, view, asset) as unknown as Props)),
    income: incomeProps(state),
    properties: propertiesProps(state, view),
    property: ids.properties.map((property) => propertyProps(state, view, property)),
    splits: splitsProps(state, view),
  };
}

const idsOf = (book: SampleBook) => ({
  goals: book.goals.map((g) => g.id),
  accounts: book.accounts.map((a) => a.id),
  assets: book.assets.map((a) => a.id),
  properties: book.properties.map((p) => p.id),
});

/** Hace lo mismo en los dos sitios, a las mismas horas, y compara lo que responde cada acción y cómo queda cada pantalla. */
async function sameInBoth(scenario: (run: Run) => Promise<unknown>): Promise<void> {
  const book = buildSampleBook(todayISO(), "es");
  await seed(book);
  const store = createDemoStore(todayISO(), "es");
  const play = async (call: Run) => {
    let clock = START;
    const log: unknown[] = [];
    await scenario(async (action, ...args) => {
      vi.setSystemTime((clock += 1_000));
      const result = await call(action, ...args);
      log.push(result);
      return result;
    });
    return log;
  };
  const server = await play((action, ...args) => action(...args));
  const demo = await play((action, ...args) => store.action(action)(...args));
  expect(comparable(demo)).toEqual(comparable(server));

  // Lo que se ha borrado ya no tiene pantalla propia.
  const { state } = store.get();
  const ids = { ...idsOf(book), goals: state.goals.map((g) => g.id).filter((id) => book.goals.some((g) => g.id === id)) };
  const [expected, actual] = [await fromServer(ids), fromDemo(store, ids)];
  for (const key of Object.keys(expected)) expect(comparable(actual[key]), key).toEqual(comparable(expected[key]));
}

/** Lo que devuelve una acción que tiene que salir bien. */
async function done<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const settled = await result;
  if (!settled.ok) throw new Error(settled.error);
  return settled.data;
}

const today = "2026-12-22";
const expense = (extra: object = {}) => ({ kind: "expense", amountCents: 12_34, currency: "EUR", date: today, categoryId: "ocio", ...extra });

// ───────────────────────── Las pruebas ─────────────────────────

describe("las pantallas de la demo reciben lo mismo que las de la aplicación", () => {
  it.each(["2026-12-22", "2027-01-01", "2027-03-31", "2028-02-29"])("sin tocar nada, el %s", async (day) => {
    vi.setSystemTime(Date.parse(`${day}T10:00:00Z`));
    const book = buildSampleBook(day, "es");
    await seed(book);
    const ids = idsOf(book);
    const [expected, actual] = [await fromServer(ids), fromDemo(createDemoStore(day, "es"), ids)];
    for (const key of Object.keys(expected)) expect(comparable(actual[key]), key).toEqual(comparable(expected[key]));
  });

  it("y el inicio suma lo mismo que ellas", async () => {
    const book = buildSampleBook(today, "es");
    await seed(book);
    const { getWealth } = await import("@/features/dashboard/wealth");
    const server = await fromServer(idsOf(book));
    const accounts = server.accounts as { accounts: Parameters<typeof getWealth>[0]["accounts"]; totalCents: number };
    const wealth = await getWealth({ properties: book.properties, recurring: book.recurring, accounts: accounts.accounts, currency: "EUR", today });
    const home = summarizeSample(book, today, "es");
    expect(wealth).toMatchObject(home.wealth);
    expect(home.accountsCents).toBe(accounts.totalCents);
    expect(home.investmentsCents).toBe((server.portfolio as { totals: Portfolio["totals"] }).totals.valueCents);
    expect(home.netWorthCents).toBe(home.accountsCents + home.investmentsCents + home.walletsCents + wealth.netCents);
  });
});

describe("lo que se hace en la demo deja lo mismo que en la aplicación", () => {
  it("movimientos: apuntar, cambiar, borrar y deshacer", () =>
    sameInBoth(async (run) => {
      const tx = await done(run(createTransactionAction, expense({ merchant: "  Bolera  ", note: "", accountId: "casa", tagIds: ["amigos", "amigos"], taxCents: 2_00 })));
      await done(run(updateTransactionAction, tx.id, { amountCents: 20_00, accountId: "nomina", tagIds: [], merchant: "" }));
      const gone = await done(run(deleteTransactionAction, tx.id));
      await done(run(restoreTransactionAction, gone));
      await done(run(restoreTransactionAction, gone));
      // Lo que apuntó la otra persona, al sacarlo de la cuenta compartida.
      await done(run(updateTransactionAction, "mes-mercado", { accountId: "efectivo" }));
      await done(run(deleteTransactionAction, "mes-cena"));
    }));

  it("movimientos: los mismos errores", () =>
    sameInBoth(async (run) => {
      await run(createTransactionAction, expense({ amountCents: 0 }));
      await run(createTransactionAction, expense({ taxCents: 99_99 }));
      await run(updateTransactionAction, "no-existe", { amountCents: 1 });
      await run(deleteTransactionAction, "no-existe");
    }));

  it("etiquetas: crear y poner a varios", () =>
    sameInBoth(async (run) => {
      const tag = await done(run(createTagAction, { name: " Regalos " }));
      await run(createTagAction, { name: "regálos" });
      await run(createTagAction, { name: " " });
      await done(run(tagTransactionsAction, { ids: ["mes-compra", "mes-cena", "mes-abono"], add: [tag.id], remove: ["amigos"] }));
      await done(run(tagTransactionsAction, { ids: ["mes-compra"], add: [], remove: [tag.id, "casa"] }));
    }));

  it("recurrentes: crear con atrasos, cambiar, pausar, confirmar, saltar y deshacer", () =>
    sameInBoth(async (run) => {
      const input = { name: "Seguro", kind: "subscription", amountCents: 30_00, frequency: { unit: "month", every: 1 }, mode: "auto", currency: "EUR", chargeDay: 5, startDate: "2026-12-05", categoryId: "otros-gastos", accountId: "nomina", note: "" };
      const row = await done(run(recurring.saveRecurringAction, null, input, ZONE));
      await done(run(recurring.saveRecurringAction, row.id, { ...input, amountCents: 35_00, name: "Seguro de casa" }, ZONE));
      await done(run(recurring.pauseRecurringAction, "musica", true));
      await done(run(recurring.pauseRecurringAction, row.id, true));
      await done(run(recurring.pauseRecurringAction, row.id, false));
      await done(run(recurring.confirmChargeAction, "gimnasio", { date: today, amountCents: 33_00, paidOn: addDays(today, -1) }));
      await run(recurring.confirmChargeAction, "gimnasio", { date: today });
      await done(run(recurring.undoChargeAction, "gimnasio", today));
      await run(recurring.undoChargeAction, "gimnasio", today);
      await done(run(recurring.skipChargeAction, "gimnasio", today));
      await done(run(recurring.deleteRecurringAction, "fibra"));
      await run(recurring.saveRecurringAction, null, { ...input, name: " " }, ZONE);
      await run(recurring.pauseRecurringAction, "no-existe", true);
    }));

  it("recurrentes: deshacer una cuota devuelve la deuda y una propuesta descartada no vuelve", async () => {
    const [suggestion] = suggestionsFor(createDemoStore(today, "es").get().state, { ...i18nFor("es"), today });
    expect(suggestion).toBeDefined();
    await sameInBoth(async (run) => {
      const { recurring: rows } = buildSampleBook(today, "es");
      const last = rows.find((r) => r.id === "hipoteca")?.log?.at(-1)?.date ?? "";
      await done(run(recurring.undoChargeAction, "hipoteca", last));
      await done(run(recurring.confirmChargeAction, "hipoteca", { date: last }));
      await done(run(recurring.dismissSuggestionAction, suggestion.key));
    });
  });

  it("objetivos: crear, apartar, retirar, archivar y borrar", () =>
    sameInBoth(async (run) => {
      const input = { name: "Bici", icon: GOAL_ICONS[0].key, color: CHART_COLORS[0], targetCents: 600_00, currency: "EUR", deadline: "2027-06-01", accountId: null };
      const goal = await done(run(goals.saveGoalAction, null, input));
      await done(run(goals.addContributionAction, goal.id, { kind: "add", amountCents: 100_00, date: today, note: " " }));
      await run(goals.addContributionAction, goal.id, { kind: "withdraw", amountCents: 100_01, date: today, note: null });
      await run(goals.addContributionAction, "imprevistos", { kind: "add", amountCents: 1_00, date: today, note: null });
      await run(goals.addContributionAction, goal.id, { kind: "add", amountCents: 1_00, date: addDays(today, 1), note: null });
      await done(run(goals.saveGoalAction, goal.id, { ...input, targetCents: 90_00 }));
      await done(run(goals.markGoalCelebratedAction, goal.id));
      await done(run(goals.saveGoalAction, goal.id, { ...input, targetCents: 95_00 }));
      await run(goals.saveGoalAction, null, { ...input, deadline: addDays(today, -1) });
      await run(goals.saveGoalAction, null, { ...input, name: " " });
      await done(run(goals.archiveGoalAction, "imprevistos"));
      await run(goals.saveGoalAction, "imprevistos", input);
      await done(run(goals.archiveGoalAction, goal.id));
      await done(run(goals.restoreGoalAction, goal.id));
      await done(run(goals.deleteGoalAction, "portatil"));
    }));

  it("objetivos: no se borra una aportación ya retirada", () =>
    sameInBoth(async (run) => {
      const { contributions } = buildSampleBook(today, "es").goals.find((g) => g.id === "viaje")!;
      await done(run(goals.deleteContributionAction, "viaje", contributions[0].id));
      const rest = contributions.slice(1).reduce((sum, c) => sum + c.amountCents, 0);
      await done(run(goals.addContributionAction, "viaje", { kind: "withdraw", amountCents: rest, date: today, note: null }));
      await run(goals.deleteContributionAction, "viaje", contributions[1].id);
    }));

  it("cuentas: traspasar, borrar el traspaso y marcar pagada una deuda", () =>
    sameInBoth(async (run) => {
      const input = { fromAccountId: "nomina", toAccountId: "ahorro", amountCents: 50_00, receivedCents: null, date: today, note: " " };
      const transfer = await done(run(createTransferAction, input));
      await done(run(createTransferAction, { ...input, amountCents: 5_00 }));
      await done(run(deleteTransferAction, transfer.id));
      await run(deleteTransferAction, transfer.id);
      await run(createTransferAction, { ...input, toAccountId: "nomina" });
      const { debts } = accountProps(createDemoStore(today, "es").get().state, { ...i18nFor("es"), today }, "casa")?.balance as NonNullable<AccountScreenProps["balance"]>;
      const [{ fromId, toId, amountCents }] = debts;
      await done(run(settleDebtAction, "casa", { fromId, toId, amountCents }));
      await run(settleDebtAction, "casa", { fromId, toId, amountCents });
      await run(undoSettlementAction, "casa", "no-existe");
    }));

  it("gastos divididos: crear, cobrar, corregir y borrar", () =>
    sameInBoth(async (run) => {
      const input = { title: "Concierto", totalCents: 100_01, currency: "EUR", date: addDays(today, -2), mode: "equal" as const, includeMe: true, myShareCents: 0, people: [{ name: "Sam" }, { name: "Alex" }], categoryId: "ocio", accountId: "nomina", note: null };
      const split = await done(run(splits.saveSplitAction, null, input));
      const [sam, alex] = split.participants.filter((p) => !p.isMe);
      await done(run(splits.setPaidAction, { splitId: split.id, participantId: sam.id, paid: true }));
      await done(run(splits.setPaidAction, { splitId: split.id, participantId: alex.id, paid: true }));
      await done(run(splits.setPaidAction, { splitId: split.id, participantId: alex.id, paid: false }));
      await done(run(splits.saveSplitAction, split.id, { ...input, title: "Concierto de ayer", totalCents: 90_00, people: [{ id: sam.id, name: "Samu" }, { id: alex.id, name: "Alex" }] }));
      await done(run(splits.saveSplitAction, split.id, { ...input, people: [{ id: alex.id, name: "Alex" }] }));
      await run(splits.saveSplitAction, null, { ...input, mode: "custom", people: [{ name: "Sam", shareCents: 1 }] });
      await run(splits.saveSplitAction, null, { ...input, title: " " });
      await run(splits.setPaidAction, { splitId: split.id, participantId: "no-existe", paid: true });
      await done(run(splits.deleteSplitAction, "cena"));
    }));

  it("gastos divididos: volver a apuntar uno cuyo gasto se borró", () =>
    sameInBoth(async (run) => {
      const { expenseTxId } = buildSampleBook(today, "es").splits.find((s) => s.id === "casa-rural")!;
      await done(run(deleteTransactionAction, expenseTxId ?? ""));
      await done(run(splits.recordSplitAction, "casa-rural"));
    }));

  it("inmuebles: apuntar y borrar lo que vale", () =>
    sameInBoth(async (run) => {
      await done(run(saveValuationAction, "playa", { date: today, cents: 140_000_00 }));
      await done(run(saveValuationAction, "playa", { date: today, cents: 141_000_00 }));
      await run(saveValuationAction, "playa", { date: addDays(today, 1), cents: 1_00 });
      await run(saveValuationAction, "playa", { date: "1990-01-01", cents: 1_00 });
      await done(run(deleteValuationAction, "playa", today));
    }));
});
