import { describe, expect, it } from "vitest";
import type { RecurringExpense, Transaction } from "@/lib/db/schema";
import { detectRecurring } from "./detect";

const TODAY = "2026-12-20";
let n = 0;
const tx = (merchant: string | null, date: string, amountCents = 1000, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, userId: "u", kind: "expense", amountCents, currency: "EUR", date, time: null, categoryId: "otros-gastos", merchant, note: null, paymentMethod: null, taxCents: null, receiptId: null, accountId: null, createdAt: n, updatedAt: n, ...extra,
});
const monthly = (merchant: string, days: string[], amounts: number[] = [], extra: Partial<Transaction> = {}) => days.map((d, i) => tx(merchant, d, amounts[i] ?? 1000, extra));
const find = (list: Transaction[], rows: Partial<RecurringExpense>[] = [], dismissed: string[] = []) => detectRecurring(list, rows as RecurringExpense[], TODAY, dismissed);

describe("detectar recurrentes", () => {
  it("propone lo que se repite cada mes, aunque el importe varíe un poco", () => {
    const light = monthly("Luz", ["2026-09-12", "2026-10-13", "2026-11-12", "2026-12-14"], [6000, 5200, 7100, 6500], { categoryId: "suministros", accountId: "a1" });
    expect(find(light)).toMatchObject([
      { name: "Luz", kind: "utility", amountCents: 6500, frequency: { unit: "month", every: 1 }, chargeDay: 13, nextDate: "2027-01-13", times: 4, categoryId: "suministros", accountId: "a1" },
    ]);
  });

  it("reconoce el último día del mes, los ingresos, las semanas y los años", () => {
    expect(find(monthly("Empresa", ["2026-09-30", "2026-10-31", "2026-11-30"], [200000, 200000, 210000], { kind: "income", categoryId: "nomina" }))).toMatchObject([{ kind: "salary", chargeDay: 31, nextDate: "2026-12-31" }]);
    expect(find(monthly("Clase", ["2026-11-24", "2026-12-01", "2026-12-08", "2026-12-15"]))).toMatchObject([{ frequency: { unit: "week", every: 1 }, nextDate: "2026-12-22" }]);
    expect(find(monthly("Seguro coche", ["2025-01-10", "2026-01-10"], [30000, 32000], { categoryId: "seguros" }))).toMatchObject([{ kind: "insurance", amountCents: 32000, frequency: { unit: "month", every: 12 }, nextDate: "2027-01-10" }]);
  });

  it("la cuota se encuentra aunque en el mismo sitio se compren otras cosas", () => {
    const shop = [...monthly("Tienda", ["2026-10-03", "2026-11-03", "2026-12-03"], [499, 499, 499]), tx("Tienda", "2026-11-20", 3500), tx("Tienda", "2026-12-01", 8000)];
    expect(find(shop)).toMatchObject([{ amountCents: 499, nextDate: "2027-01-03" }]);
  });

  it("no propone la compra de cada semana, lo irregular, lo que ya acabó ni lo que no tiene nombre", () => {
    expect(find(monthly("Súper", ["2026-11-21", "2026-11-28", "2026-12-05", "2026-12-12"], [4000, 9000, 6200, 7500]))).toEqual([]);
    expect(find(monthly("Bar", ["2026-10-02", "2026-10-20", "2026-12-01"]))).toEqual([]);
    expect(find(monthly("Gimnasio", ["2026-06-01", "2026-07-01", "2026-08-01"]))).toEqual([]);
    expect(find(["2026-10-05", "2026-11-05", "2026-12-05"].map((d) => tx(null, d)))).toEqual([]);
    expect(find(monthly("Dos veces", ["2026-11-05", "2026-12-05"]))).toEqual([]);
  });

  it("en un extracto reconoce el mismo comercio aunque cambien el número de tarjeta o la fecha", () => {
    const bank = ["COMPRA TARJ. 5402XXXXXXXX1234 STREAMING 05/10", "COMPRA TARJ. 5402XXXXXXXX1234 STREAMING 05/11", "COMPRA TARJ. 9911XXXXXXXX0001 STREAMING 05/12"];
    expect(find(bank.map((merchant, i) => tx(merchant, ["2026-10-05", "2026-11-05", "2026-12-05"][i])))).toMatchObject([{ times: 3, nextDate: "2027-01-05" }]);
  });

  it("los cobros de una inversión no se proponen: ya salen en la agenda", () => {
    const days = ["2026-10-05", "2026-11-05", "2026-12-05"];
    expect(find(days.map((d) => tx("Depósito", d, 1000, { id: `cobro-${d}`, kind: "income" })))).toEqual([]);
  });

  it("no repite los que ya están, los que apuntó un recurrente ni los descartados", () => {
    const days = ["2026-10-05", "2026-11-05", "2026-12-05"];
    expect(find(monthly("NETFLIX.COM", days), [{ name: "Netflix", kind: "subscription" }])).toEqual([]);
    expect(find(monthly("NETFLIX.COM", days), [{ name: "Netflix", kind: "salary" }])).toHaveLength(1);
    expect(find(days.map((d) => tx("Spotify", d, 1000, { id: `rec-x-${d}` })))).toEqual([]);
    const [suggestion] = find(monthly("Spotify", days));
    expect(find(monthly("Spotify", days), [], [suggestion.key])).toEqual([]);
  });
});
