import { describe, expect, it } from "vitest";
import type { RecurringExpense, Transaction } from "@/lib/db/schema";
import { subscriptionChanges } from "./subscriptions";

const TODAY = "2026-12-20";
const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };
let n = 0;
const tx = (merchant: string | null, date: string, amountCents: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, userId: "u", kind: "expense", amountCents, currency: "EUR", date, time: null, categoryId: "suscripciones", merchant, note: null, paymentMethod: null, taxCents: null, receiptId: null, accountId: null, createdAt: n, updatedAt: n, ...extra,
});
const DAYS = ["2026-07-05", "2026-08-05", "2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"];
/** Un cobro cada mes, acabando en noviembre si no se dice otra cosa. */
const monthly = (merchant: string, amounts: number[], extra: Partial<Transaction> = {}, days = DAYS.slice(5 - amounts.length, 5)) => amounts.map((amount, i) => tx(merchant, days[i], amount, extra));
/** Compras de otras cosas, para que haya historia y las cuentas estén al día. */
const life = [tx("Mercado", "2026-01-10", 3000, { categoryId: "supermercado" }), tx("Mercado", "2026-12-18", 3500, { categoryId: "supermercado" })];
const row = (extra: Partial<RecurringExpense>) =>
  ({ id: "r1", kind: "subscription", name: "Música", monthlyCents: 999, currency: "EUR", chargeDay: 5, startDate: "2026-01-05", since: "2026-01-05", endDate: null, pendingCents: null, annualRate: null, categoryId: "suscripciones", lastPaidMonth: null, note: null, createdAt: 1, updatedAt: 1, ...extra }) as RecurringExpense;
const review = (list: Transaction[], { recurring = [] as RecurringExpense[], month = NOVEMBER, today = TODAY } = {}) => subscriptionChanges({ transactions: [...life, ...list], recurring, month, today });
const NOTHING = { rises: [], added: [], stopped: [], twice: [] };

describe("subidas de precio", () => {
  it("dice cuánto antes, cuánto ahora y cuánto supone al año", () => {
    const { rises } = review([...monthly("Cine en casa", [999, 999, 1299])]);
    expect(rises).toEqual([{ name: "Cine en casa", currency: "EUR", search: "Cine en casa", date: "2026-11-05", beforeCents: 999, nowCents: 1299, frequency: { unit: "month", every: 1 }, yearlyCents: 3600 }]);
  });

  it("un seguro anual cuenta una vez al año", () => {
    const list = [tx("Seguro hogar", "2025-11-10", 20000, { categoryId: "seguros" }), tx("Seguro hogar", "2026-11-12", 23000, { categoryId: "seguros" })];
    expect(review(list).rises).toMatchObject([{ beforeCents: 20000, nowCents: 23000, yearlyCents: 3000 }]);
  });

  it("un recibo variable no es una subida, aunque esté apuntado como recurrente", () => {
    const light = { categoryId: "suministros" };
    expect(review(monthly("Luz", [6100, 5400, 7200, 9800], light)).rises).toEqual([]);
    expect(review(monthly("Luz", [6100, 6100, 9800], light)).rises).toEqual([]);
    // Apuntado solo con el importe previsto y, cuando llega el recibo, corregido.
    const booked = DAYS.slice(1, 5).map((d, i) => tx("Luz", d, i === 3 ? 8200 : 6000, { ...light, id: `rec-luz-${d}` }));
    expect(review(booked, { recurring: [row({ id: "luz", name: "Luz", kind: "utility", categoryId: "suministros", mode: "auto" })] }).rises).toEqual([]);
    // Un servicio que se paga por uso, tampoco.
    expect(review(monthly("Nube", [310, 455, 290, 612])).rises).toEqual([]);
  });

  it("una cuota sin clasificar sube solo si llevaba tres veces igual", () => {
    const other = { categoryId: "salud" };
    expect(review(monthly("Gimnasio", [3500, 3500, 3500, 3900], other)).rises).toMatchObject([{ name: "Gimnasio", yearlyCents: 4800 }]);
    expect(review(monthly("Gimnasio", [3500, 3500, 3900], other)).rises).toEqual([]);
    expect(review(monthly("Fibra", [3000, 3000, 3000, 3500], { categoryId: "suministros" })).rises).toHaveLength(1);
  });

  it("ni bajar, ni seguir igual, ni redondear es subir", () => {
    expect(review(monthly("Cine en casa", [1299, 1299, 999]))).toEqual(NOTHING);
    expect(review(monthly("Cine en casa", [999, 999, 999]))).toEqual(NOTHING);
    expect(review(monthly("Seguro", [3333, 3333, 3334]))).toEqual(NOTHING);
  });

  it("reconoce el comercio aunque el banco cambie el texto, y distingue la cuota de otras compras", () => {
    const bank = [tx("COMPRA TARJ. 5402XXXXXXXX1234 MUSICA 05/09", DAYS[2], 999), tx("COMPRA TARJ. 5402XXXXXXXX1234 MUSICA 05/10", DAYS[3], 999), tx("COMPRA TARJ. 9911XXXXXXXX0001 MUSICA.COM 05/11", DAYS[4], 1099)];
    expect(review(bank).rises).toMatchObject([{ beforeCents: 999, nowCents: 1099, search: expect.stringMatching(/musica/i) }]);
    const shop = [...monthly("Tienda", [499, 499, 599]), tx("Tienda", "2026-10-20", 3500, { categoryId: "compras" }), tx("Tienda", "2026-11-01", 8000, { categoryId: "compras" })];
    expect(review(shop)).toMatchObject({ rises: [{ beforeCents: 499, nowCents: 599 }], added: [], stopped: [], twice: [] });
  });

  it("solo mira el mes que se repasa, y sale igual aunque luego vuelva a subir", () => {
    const list = monthly("Cine en casa", [999, 999, 1299, 1499], {}, DAYS.slice(2));
    expect(review(list).rises).toMatchObject([{ beforeCents: 999, nowCents: 1299 }]);
    expect(review(list, { month: { from: "2026-12-01", to: "2026-12-31" } }).rises).toEqual([]);
    expect(review(list, { month: { from: "2026-10-01", to: "2026-10-31" } })).toEqual(NOTHING);
  });

  it("el nombre de un recurrente renombrado sigue siendo el mismo cobro, y manda su ritmo", () => {
    const booked = [tx("Pelis", DAYS[3], 999, { id: `rec-r1-${DAYS[3]}` }), tx("Cine en casa", DAYS[4], 1199, { id: `rec-r1-${DAYS[4]}` })];
    expect(review(booked, { recurring: [row({ name: "Cine en casa", mode: "ask" })] })).toMatchObject({ rises: [{ name: "Cine en casa", yearlyCents: 2400 }], added: [] });
  });
});

describe("nuevas", () => {
  it("la primera vez que aparece una suscripción", () => {
    expect(review([tx("Revista", "2026-11-12", 450)])).toEqual({ ...NOTHING, added: [{ name: "Revista", currency: "EUR", search: "Revista", date: "2026-11-12", amountCents: 450 }] });
    expect(review(monthly("Revista", [450, 450])).added).toEqual([]);
  });

  it("sin historia de antes no se puede saber si es nueva", () => {
    const list = [tx("Mercado", "2026-10-20", 3000, { categoryId: "supermercado" }), tx("Revista", "2026-11-12", 450)];
    expect(subscriptionChanges({ transactions: list, recurring: [], month: NOVEMBER, today: TODAY }).added).toEqual([]);
  });

  it("otra cuota en el mismo sitio es nueva si las de antes siguen; si una falta, puede ser la misma con otro precio", () => {
    const cloud = monthly("Fruta", [99, 99, 99]);
    expect(review([...cloud, tx("Fruta", "2026-11-18", 1099)]).added).toMatchObject([{ amountCents: 1099 }]);
    expect(review([...cloud, ...monthly("Fruta", [1099, 1099], {}, ["2026-09-18", "2026-10-18"]), tx("Fruta", "2026-11-18", 1299)]).added).toEqual([]);
  });

  it("lo que ya se pagaba cada mes no es nuevo por pasarlo a Suscripciones", () => {
    expect(review([...monthly("Gimnasio", [3500, 3500, 3500], { categoryId: "salud" }, DAYS.slice(1, 4)), tx("Gimnasio", "2026-11-05", 3900)]).added).toEqual([]);
  });

  it("una compra suelta no es una suscripción nueva", () => {
    expect(review([tx("Librería", "2026-11-12", 1800, { categoryId: "ocio" })])).toEqual(NOTHING);
  });
});

describe("dejan de cobrarse", () => {
  const until = (last: number) => monthly("Diario", DAYS.slice(0, last).map(() => 700), {}, DAYS.slice(0, last));

  it("la que tocaba en el mes y no ha llegado, pasado el margen", () => {
    expect(review(until(4)).stopped).toEqual([{ name: "Diario", currency: "EUR", search: "Diario", amountCents: 700, lastDate: "2026-10-05", expectedDate: "2026-11-05" }]);
    expect(review(until(4), { today: "2026-11-15" }).stopped).toEqual([]);
    // El mes siguiente ya no se repite: no se esperaba entonces.
    expect(review(until(4), { month: { from: "2026-12-01", to: "2026-12-31" }, today: "2027-01-20" }).stopped).toEqual([]);
  });

  it("no si solo se retrasó, si falta por apuntar todo lo demás o si ya sale por confirmar", () => {
    expect(review([...until(4), tx("Diario", "2026-12-05", 700)]).stopped).toEqual([]);
    const outdated = [tx("Mercado", "2026-01-10", 3000, { categoryId: "supermercado" }), ...until(4)];
    expect(subscriptionChanges({ transactions: outdated, recurring: [], month: NOVEMBER, today: TODAY }).stopped).toEqual([]);
    expect(review(until(4), { recurring: [row({ name: "Diario", mode: "ask" })] }).stopped).toEqual([]);
    expect(review(until(4), { recurring: [row({ name: "Diario", mode: "ask", pausedOn: "2026-10-20" })] }).stopped).toHaveLength(1);
  });

  it("mira que la cuenta en la que se cobraba esté al día", () => {
    const inBank = until(4).map((t) => ({ ...t, accountId: "banco" }));
    expect(review(inBank).stopped).toEqual([]);
    expect(review([...inBank, tx("Bar", "2026-12-01", 900, { categoryId: "restaurantes", accountId: "banco" })]).stopped).toHaveLength(1);
  });

  it("dejar de ir a un sitio no es dejar una cuota", () => {
    expect(review(monthly("Restaurante", [2500, 3100, 2800], { categoryId: "restaurantes" }, DAYS.slice(1, 4))).stopped).toEqual([]);
  });

  it("seguir comprando en la tienda no esconde que se dejó su suscripción, ni parece una subida", () => {
    expect(review([...until(4), tx("Diario", "2026-11-22", 2500, { categoryId: "compras" })])).toMatchObject({ rises: [], added: [], stopped: [{ name: "Diario" }] });
  });
});

describe("cobradas dos veces", () => {
  it("dos cargos iguales en pocos días", () => {
    expect(review([...monthly("Cine en casa", [999, 999, 999]), tx("Cine en casa", "2026-11-07", 999)])).toEqual({
      ...NOTHING,
      twice: [{ name: "Cine en casa", currency: "EUR", search: "Cine en casa", amountCents: 999, dates: ["2026-11-05", "2026-11-07"], bookedTwice: false }],
    });
  });

  it("cada 30 días puede caer dos veces en el mismo mes, y eso no es repetirse", () => {
    const list = ["2026-08-31", "2026-10-01", "2026-10-31"].map((d) => tx("Cine en casa", d, 999));
    expect(review(list, { month: { from: "2026-10-01", to: "2026-10-31" } })).toEqual(NOTHING);
  });

  it("no si se devolvió, si pasa todos los meses o si es algo que se compra a menudo", () => {
    const twice = [...monthly("Cine en casa", [999, 999, 999]), tx("Cine en casa", "2026-11-07", 999)];
    expect(review([...twice, tx("CINE EN CASA", "2026-11-20", 999, { kind: "income", categoryId: "reembolsos" })]).twice).toEqual([]);
    const two = DAYS.slice(1, 5).flatMap((d) => [tx("Coro", d, 2000), tx("Coro", d, 2000)]);
    expect(review(two)).toEqual(NOTHING);
    const coffee = ["2026-11-03", "2026-11-03", "2026-11-04", "2026-11-06"].map((d) => tx("Café", d, 140, { categoryId: "restaurantes" }));
    expect(review(coffee)).toEqual(NOTHING);
    const lunch = ["2026-10-03", "2026-11-03", "2026-11-05"].map((d) => tx("Menú", d, 1200, { categoryId: "restaurantes" }));
    expect(review(lunch)).toEqual(NOTHING);
  });

  it("avisa de que puede ser el mismo si uno lo apuntó un recurrente", () => {
    const list = [tx("Música", "2026-11-05", 999, { id: "rec-r1-2026-11-05" }), tx("MUSICA.COM", "2026-11-06", 999)];
    expect(review([...monthly("Música", [999, 999], {}, DAYS.slice(2, 4)), ...list], { recurring: [row({})] }).twice).toMatchObject([{ bookedTwice: true }]);
  });
});

it("los movimientos futuros no cuentan todavía", () => {
  expect(review([...monthly("Cine en casa", [999, 999, 999]), tx("Cine en casa", "2026-12-28", 1299)], { month: { from: "2026-12-01", to: "2026-12-31" } })).toEqual(NOTHING);
});
