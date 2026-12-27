import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguageAction } from "@/components/i18n/actions";
import { saveAccountAction } from "@/features/accounts/actions";
import { addPaymentAction } from "@/features/investments/actions";
import { buildSampleBook } from "@/features/onboarding/sample-book";
import { summarizeSample } from "@/features/onboarding/sample";
import { createTransactionAction, updateTransactionAction } from "@/features/transactions/actions";
import { INCOME_PATH } from "@/features/investments/types";
import { routes } from "@/lib/site";
import { fromHash, hasScreen, hashOf, isAppPath, screenAt } from "./location";
import { createDemoStore } from "./store";

// Si algo de la demo llega a la sesión, a la base de datos, a un proveedor o a la red, la prueba falla.
const forbidden = vi.hoisted(() => (what: string) => () => {
  throw new Error(`La demo ha usado ${what}`);
});
vi.mock("@/server/session", () => ({ requireUser: forbidden("la sesión"), getCurrentUser: forbidden("la sesión"), requireApiUser: forbidden("la sesión") }));
vi.mock("@/server/market", () => ({ getMarketData: forbidden("los precios"), getQuotes: forbidden("los precios"), getFxRate: forbidden("los cambios") }));
vi.mock("@/lib/kv", () => ({ kv: new Proxy({}, { get: (_, name) => forbidden(`la base de datos (${String(name)})`) }) }));

const TODAY = "2026-12-22";
const expense = { kind: "expense", amountCents: 25_00, currency: "EUR", date: TODAY, categoryId: "ocio", merchant: "Bolera", accountId: "nomina" };

beforeEach(() => vi.stubGlobal("fetch", forbidden("la red")));
afterEach(() => vi.unstubAllGlobals());

describe("la memoria de la demo", () => {
  it("un gasto apuntado baja el patrimonio, la cuenta y el balance del mes; otra demo empieza de cero", async () => {
    const store = createDemoStore(TODAY, "es");
    const before = summarizeSample(store.get().state, TODAY, "es");
    const changed = vi.fn();
    store.subscribe(changed);
    await expect(store.action(createTransactionAction)(expense)).resolves.toMatchObject({ ok: true, data: { merchant: "Bolera" } });
    expect(changed).toHaveBeenCalledTimes(1);

    const after = summarizeSample(store.get().state, TODAY, "es");
    expect(after.expenseCents).toBe(before.expenseCents + 25_00);
    expect(after.accountsCents).toBe(before.accountsCents - 25_00);
    expect(after.netWorthCents).toBe(before.netWorthCents - 25_00);
    expect(after.transactions).toHaveLength(before.transactions.length + 1);
    expect(summarizeSample(createDemoStore(TODAY, "es").get().state, TODAY, "es")).toEqual(before);
  });

  it("lo que no sabe hacer lo dice, sin llamar a la acción de verdad", async () => {
    const store = createDemoStore(TODAY, "es");
    const { state } = store.get();
    expect(store.allows(saveAccountAction)).toBe(false);
    expect(store.allows(addPaymentAction)).toBe(false);
    expect(store.allows(createTransactionAction)).toBe(true);
    await expect(store.action(saveAccountAction)(null, {})).resolves.toEqual({ ok: false, error: "Esto no se puede hacer en la demo. En tu cuenta, sí." });
    expect(store.get().state).toBe(state);
  });

  it("solo lleva euros, y lo dice", async () => {
    const result = await createDemoStore(TODAY, "en").action(createTransactionAction)({ ...expense, currency: "USD" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { currency: expect.stringContaining("only uses euros") } });
  });

  it("un fallo inesperado se dice, no se queda sin respuesta ni cambia nada", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createDemoStore(TODAY, "es");
    const { state } = store.get();
    const broken = {
      ...expense,
      get merchant(): string {
        throw new Error("roto");
      },
    };
    await expect(store.action(createTransactionAction)(broken)).resolves.toEqual({ ok: false, error: "Algo ha fallado. Inténtalo de nuevo." });
    expect(logged).toHaveBeenCalledOnce();
    expect(store.get().state).toBe(state);
    logged.mockRestore();
  });

  it("da siempre la misma función para cada acción", () => {
    const store = createDemoStore(TODAY, "es");
    expect(store.action(createTransactionAction)).toBe(store.action(createTransactionAction));
    expect(store.action(createTransactionAction)).not.toBe(createTransactionAction);
  });

  it("al cambiar de idioma traduce lo inventado y respeta lo escrito", async () => {
    const store = createDemoStore(TODAY, "es");
    await store.action(createTransactionAction)(expense);
    await store.action(updateTransactionAction)("mes-cena", { merchant: "La cena de Ana" });
    await store.action(setLanguageAction)({ lang: "en" });
    const { state, lang } = store.get();
    const merchantOf = (id: string) => state.transactions.find((tx) => tx.id === id)?.merchant;
    expect(lang).toBe("en");
    expect(merchantOf("mes-compra")).toBe("Weekly shop");
    expect(merchantOf("mes-cena")).toBe("La cena de Ana");
    expect(state.transactions.some((tx) => tx.merchant === "Bolera")).toBe(true);
    expect(state.accounts.map((a) => a.name)).toEqual(buildSampleBook(TODAY, "en").accounts.map((a) => a.name));

    await store.action(setLanguageAction)({ lang: "es" });
    expect(store.get().state.goals).toEqual(buildSampleBook(TODAY, "es").goals);
  });

  it("responde a las lecturas de las pantallas y a ninguna más", async () => {
    const store = createDemoStore(TODAY, "es");
    const { investmentsCents, walletsCents } = summarizeSample(store.get().state, TODAY, "es");
    await expect(store.read("/api/investments/summary")).resolves.toMatchObject({ totals: { valueCents: investmentsCents } });
    await expect(store.read("/api/wallets")).resolves.toMatchObject({ totalCents: walletsCents });
    for (const range of ["1M", "3M", "6M", "1Y", "MAX"]) {
      const { points } = (await store.read(`/api/investments/series?range=${range}`)) as { points: { valueCents: number }[] };
      expect(points.at(-1)?.valueCents, range).toBe(investmentsCents);
    }
    await expect(store.read("/api/assets/search?q=x")).rejects.toThrow("demo");
  });
});

describe("las direcciones de la demo", () => {
  it.each([
    [routes.app, "#/", { name: "home", id: null }],
    [routes.transactions, "#/movimientos", { name: "transactions", id: null }],
    [`${routes.accounts}/casa`, "#/cuentas/casa", { name: "accounts", id: "casa" }],
    [INCOME_PATH, "#/inversiones/cobros", { name: "investments", id: "cobros" }],
    [`${routes.goals}/a%20b`, "#/objetivos/a%20b", { name: "goals", id: "a b" }],
  ])("%s va en %s", (to, hash, screen) => {
    expect(hashOf(to)).toBe(hash);
    expect(fromHash(hash)).toEqual({ pathname: to, search: "" });
    expect(screenAt(to)).toEqual(screen);
    expect(hasScreen(to)).toBe(true);
  });

  it("conserva los filtros", () => {
    const to = `${routes.transactions}?mes=2026-11&tipo=gastos`;
    expect(hashOf(to)).toBe("#/movimientos?mes=2026-11&tipo=gastos");
    expect(fromHash(hashOf(to))).toEqual({ pathname: routes.transactions, search: "mes=2026-11&tipo=gastos" });
    expect(hashOf(`${routes.app}?x=1`)).toBe("#/?x=1");
  });

  it("un salto dentro de la página no cambia de pantalla", () => {
    expect(fromHash("#contenido")).toBeNull();
    expect(fromHash("")).toEqual({ pathname: routes.app, search: "" });
  });

  it("solo son suyas las de la aplicación", () => {
    for (const to of [routes.app, `${routes.app}?a=1`, routes.links]) expect(isAppPath(to), to).toBe(true);
    for (const to of ["/", routes.register, "/aplicacion", "https://example.com/app"]) expect(isAppPath(to), to).toBe(false);
  });

  it("no tiene las pantallas que no se enseñan ni los formularios que no podría guardar", () => {
    const missing = [routes.scan, routes.settings, routes.profile, routes.links, routes.rules, routes.investor, routes.connections, routes.assistants, routes.phonePayments, routes.monthReview, routes.collection, `${routes.sharedAccounts}/x`, `${routes.accounts}/%E0%A4%A`];
    for (const to of [...missing, `${routes.investments}?nueva=1`, `${routes.wallets}?nueva=1`, `${routes.properties}?nuevo=1`, `${INCOME_PATH}?nuevo=1`]) expect(hasScreen(to), to).toBe(false);
    expect(hasScreen(`${routes.transactions}?nuevo=gasto`)).toBe(true);
  });
});
