import { describe, expect, it, vi } from "vitest";
import type { Transaction } from "@/lib/db/schema";
import { matchesSearch } from "@/server/transactions";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));

import { createFxConverter } from "@/features/transactions/queries";
import { categoryChanges, searchFor } from "./changes";
import { i18nFor } from "@/lib/i18n";
import { countText, difference, reasonText } from "./text";

const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };
let n = 0;
const tx = (date: string, categoryId: string, amountCents: number, merchant: string | null = null, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${n++}`, userId: "u", kind: "expense", amountCents, currency: "EUR", date, categoryId, merchant, note: null, accountId: null, createdAt: n, updatedAt: n, ...extra }) as Transaction;
const changes = (list: Transaction[]) => categoryChanges(list, NOVEMBER, OCTOBER, createFxConverter("EUR"));

describe("categorías que cambian", () => {
  it("ordena por importe lo que sube y lo que baja, tres de cada como mucho", async () => {
    const up = ["ocio", "salud", "ropa", "viajes"].map((c, i) => tx("2026-11-10", c, (i + 1) * 1000));
    const { up: more, down } = await changes([...up, tx("2026-10-10", "compras", 9000), tx("2026-11-10", "compras", 2000), tx("2026-10-02", "transporte", 1000)]);
    expect(more.map((c) => [c.categoryId, c.deltaCents])).toEqual([["viajes", 4000], ["ropa", 3000], ["salud", 2000]]);
    expect(down.map((c) => [c.categoryId, c.deltaCents, c.nowCount])).toEqual([["compras", -7000, 1], ["transporte", -1000, 0]]);
  });

  it("lo explica con los gastos que más pesan, y lo que se repite no aparece", async () => {
    const list = [tx("2026-10-03", "coche", 5000, "Gasolinera"), tx("2026-11-04", "coche", 5200, "Gasolinera"), tx("2026-11-12", "coche", 42000, "Taller"), tx("2026-11-15", "coche", 300, "Aparcamiento")];
    const { up } = await changes(list);
    expect(up[0].reasons).toEqual([{ name: "Taller", nowCents: 42000, beforeCents: 0, nowCount: 1, beforeCount: 0, date: "2026-11-12", search: "Taller" }]);
  });

  it("si baja, lo explica con lo que hubo el mes anterior", async () => {
    const { down } = await changes([tx("2026-10-03", "viajes", 30000, "Hotel"), tx("2026-10-04", "viajes", 200, "Metro"), tx("2026-11-04", "viajes", 200, "Metro")]);
    expect(down[0].reasons).toMatchObject([{ name: "Hotel", nowCount: 0, beforeCents: 30000, date: "2026-10-03" }]);
  });

  it("sin un gasto que destaque, no señala ninguno", async () => {
    const small = Array.from({ length: 10 }, (_, i) => tx(`2026-11-${10 + i}`, "restaurantes", 1000, `Bar ${String.fromCharCode(97 + i).repeat(4)}`));
    const { up } = await changes(small);
    expect(up[0]).toMatchObject({ deltaCents: 10000, reasons: [] });
  });

  it("cuenta en la moneda base, y ni ingresos ni unos céntimos son un cambio", async () => {
    const list = [tx("2026-11-10", "ocio", 10000, "Club", { currency: "USD" }), tx("2026-11-10", "nomina", 200000, "Empresa", { kind: "income" }), tx("2026-10-10", "salud", 1000), tx("2026-11-10", "salud", 1050)];
    const { up, down } = await changes(list);
    expect(up.map((c) => [c.categoryId, c.deltaCents])).toEqual([["ocio", 5000]]);
    expect(down).toEqual([]);
  });

  it("lo que se busca encuentra todos los movimientos de los que habla", () => {
    const cases = [
      [{ merchant: "Taller Pepe", note: null }],
      [{ merchant: "COMPRA TARJ. 5402 MERCADO, VALENCIA 04/11", note: null }, { merchant: "COMPRA TARJ. 5402 MERCADO, VALENCIA 19/11", note: null }],
      [{ merchant: null, note: "Regalo de Ana" }],
    ];
    for (const list of cases) {
      const search = searchFor(list);
      expect(search).toBeTruthy();
      expect(list.every((row) => matchesSearch(row, search))).toBe(true);
    }
    expect(searchFor([{ merchant: null, note: null }])).toBeNull();
  });
});

describe("frases", () => {
  const es = i18nFor("es");
  const plain = (text: string) => text.replace(/\u00a0|\u202f/g, " ");

  it("la diferencia se dice con palabras y sin porcentajes absurdos", () => {
    expect(plain(difference(12000, 10000, "EUR", "en octubre", es))).toBe("20,00 € más que en octubre (+20 %)");
    expect(plain(difference(8000, 10000, "EUR", "de media", es, false))).toBe("20,00 € menos que de media");
    expect(plain(difference(12000, 0, "EUR", "en octubre", es))).toBe("120,00 € más que en octubre");
    expect(difference(100, 100, "EUR", "en octubre", es)).toBe("Lo mismo que en octubre");
  });

  it("cada gasto dice cuánto y cuándo", () => {
    const base = { name: "Taller", search: null, nowCents: 42000, beforeCents: 0, nowCount: 1, beforeCount: 0, date: "2026-11-12" };
    const names = { month: "noviembre", previous: "octubre" };
    expect(plain(reasonText(base, "EUR", names, es))).toBe("420,00 € el 12 nov");
    expect(plain(reasonText({ ...base, nowCount: 3, date: null }, "EUR", names, es))).toBe("420,00 € en 3 veces");
    expect(plain(reasonText({ ...base, beforeCents: 6000, beforeCount: 1, nowCents: 9000 }, "EUR", names, es))).toBe("90,00 €, en octubre 60,00 €");
    expect(plain(reasonText({ ...base, nowCents: 0, nowCount: 0, beforeCents: 6000, beforeCount: 1, date: "2026-10-03" }, "EUR", names, es))).toBe("60,00 € el 3 oct; en noviembre, nada");
    expect(countText({ categoryId: "x", nowCents: 5, beforeCents: 1, deltaCents: 4, nowCount: 5, beforeCount: 2, reasons: [] }, "octubre", es)).toBe("5 movimientos, 3 más que en octubre");
  });
});
