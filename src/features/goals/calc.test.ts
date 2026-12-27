import { describe, expect, it } from "vitest";
import type { MoneyAccount, SavingsGoal, Transaction } from "@/lib/db/schema";
import { buildGoalViews, byNearest, forecast, measurePace, percentOf, planDeadline, shareBalance, type MoneyData } from "./calc";

const TODAY = "2026-12-27";
const at = (date: string) => Date.parse(`${date}T10:00:00Z`);

function goal(id: string, extra: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id,
    userId: "u",
    name: id,
    icon: "plane",
    color: "#00B4D8",
    targetCents: 100_000,
    currency: "EUR",
    deadline: null,
    accountId: null,
    contributions: [],
    archived: null,
    celebratedAt: null,
    createdAt: at("2026-01-01"),
    updatedAt: at("2026-01-01"),
    ...extra,
  };
}

const contributions = (...list: [date: string, cents: number][]) =>
  list.map(([date, amountCents], i) => ({ id: `c${i}`, amountCents, date, note: null, createdAt: at(date) + i }));

function account(id: string, openingCents: number, extra: Partial<MoneyAccount> = {}): MoneyAccount {
  return { id, userId: "u", name: id, kind: "savings", currency: "EUR", openingCents, color: "#00B4D8", isDefault: false, createdAt: at("2026-06-01"), updatedAt: at("2026-06-01"), ...extra };
}

const income = (accountId: string, date: string, amountCents: number) =>
  ({ id: `${accountId}-${date}-${amountCents}`, accountId, date, amountCents, kind: "income", createdAt: at(date) }) as Transaction;

const money = (accounts: MoneyAccount[], transactions: Transaction[] = []): MoneyData => ({ accounts, transactions, transfers: [] });
const viewsOf = (goals: SavingsGoal[], data: MoneyData = money([])) => new Map(buildGoalViews(goals, data, TODAY).map((v) => [v.id, v]));

describe("porcentaje", () => {
  it("redondea hacia abajo: casi llegar no es llegar", () => {
    expect(percentOf(99_999, 100_000)).toBe(99);
    expect(percentOf(29, 100)).toBe(29);
    expect(percentOf(150_000, 100_000)).toBe(150);
    expect(percentOf(0, 100)).toBe(0);
  });
});

describe("reparto de una cuenta", () => {
  const goals = [
    goal("sin fecha", { targetCents: 50_000 }),
    goal("junio", { targetCents: 30_000, deadline: "2027-06-01" }),
    goal("marzo", { targetCents: 20_000, deadline: "2027-03-01" }),
  ];

  it("llena primero el de la fecha más próxima y lo que sobra pasa al siguiente", () => {
    expect(shareBalance(35_000, goals)).toEqual([
      { goalId: "marzo", savedCents: 20_000, aheadCents: 0 },
      { goalId: "junio", savedCents: 15_000, aheadCents: 20_000 },
      { goalId: "sin fecha", savedCents: 0, aheadCents: 50_000 },
    ]);
  });

  it.each([-5_000, 0, 1, 19_999, 20_000, 77_777, 100_000, 250_000])("con saldo %i nunca reparte más de lo que hay", (balance) => {
    const total = shareBalance(balance, goals).reduce((sum, s) => sum + s.savedCents, 0);
    expect(total).toBe(Math.min(Math.max(0, balance), 100_000));
  });

  it("a igualdad de fecha, antes el más antiguo", () => {
    const same = [goal("b", { createdAt: 2 }), goal("a", { createdAt: 1 })];
    expect(shareBalance(100, same).map((s) => s.goalId)).toEqual(["a", "b"]);
  });
});

describe("ritmo real", () => {
  it("no se inventa con poca historia: un solo día de aportaciones o menos de un mes", () => {
    expect(measurePace([], TODAY)).toEqual({ known: false });
    expect(measurePace([{ date: "2026-08-01", cents: 500 }], TODAY)).toEqual({ known: false });
    expect(measurePace([{ date: "2026-08-01", cents: 500 }, { date: "2026-08-01", cents: 100 }], TODAY)).toEqual({ known: false });
    expect(measurePace([{ date: "2026-12-01", cents: 500 }, { date: "2026-12-20", cents: 500 }], TODAY)).toEqual({ known: false });
    // Lo apuntado para más adelante todavía no ha pasado.
    expect(measurePace([{ date: "2026-08-01", cents: 500 }, { date: "2027-01-20", cents: 500 }], TODAY)).toEqual({ known: false });
  });

  it("lo que ya se tenía al empezar no cuenta como ritmo", () => {
    const pace = measurePace([{ date: "2026-10-28", cents: 500_000 }, { date: "2026-11-27", cents: 10_000 }, { date: "2026-12-27", cents: 10_000 }], TODAY);
    expect(pace).toEqual({ known: true, changeCents: 20_000, days: 60, monthlyCents: 10_146 });
  });

  it("solo mira los últimos meses, y una retirada lo baja", () => {
    const steps = [{ date: "2024-01-01", cents: 900_000 }, { date: "2025-01-01", cents: 900_000 }, { date: "2026-11-01", cents: 18_000 }, { date: "2026-12-01", cents: -6_000 }];
    expect(measurePace(steps, TODAY)).toMatchObject({ changeCents: 12_000, days: 180 });
  });
});

describe("fecha estimada", () => {
  const pace = { known: true, changeCents: 6_000, days: 60, monthlyCents: 3_044 } as const;

  it("reparte lo que falta al ritmo real y compara con la fecha límite", () => {
    // 100 céntimos al día: 10.000 céntimos son 100 días.
    expect(forecast(10_000, pace, null, TODAY)).toMatchObject({ kind: "date", date: "2027-04-06", lateDays: null });
    expect(forecast(10_000, pace, "2027-04-06", TODAY)).toMatchObject({ lateDays: 0 });
    expect(forecast(10_000, pace, "2027-04-01", TODAY)).toMatchObject({ lateDays: 5 });
  });

  it("sin datos, sin avance o a más de 50 años no da ninguna fecha", () => {
    expect(forecast(10_000, { known: false }, null, TODAY)).toEqual({ kind: "unknown" });
    expect(forecast(10_000, { ...pace, changeCents: 0, monthlyCents: 0 }, null, TODAY)).toMatchObject({ kind: "stalled" });
    expect(forecast(10_000, { ...pace, changeCents: -500, monthlyCents: -254 }, null, TODAY)).toMatchObject({ kind: "stalled", monthlyCents: -254 });
    expect(forecast(1_000_000_000, pace, null, TODAY)).toMatchObject({ kind: "far" });
    expect(forecast(0, { known: false }, null, TODAY)).toEqual({ kind: "reached" });
  });
});

describe("ritmo necesario", () => {
  it("reparte lo que falta entre los meses que quedan, hacia arriba", () => {
    // 365 días = 11,99 meses.
    expect(planDeadline(120_000, "2027-12-27", TODAY)).toEqual({ kind: "monthly", monthlyCents: 10_007 });
  });

  it("cuadra con la fecha estimada: a ese ritmo se llega a tiempo, y a uno menor no", () => {
    const plan = planDeadline(120_000, "2027-08-15", TODAY);
    if (plan.kind !== "monthly") throw new Error("se esperaba un ritmo mensual");
    // El mismo ritmo medido en 100 días.
    const during = (monthly: number) => ({ known: true, changeCents: (monthly * 100) / (365.25 / 12), days: 100, monthlyCents: monthly }) as const;
    expect(forecast(120_000, during(plan.monthlyCents), "2027-08-15", TODAY)).toMatchObject({ lateDays: 0 });
    expect(forecast(120_000, during(plan.monthlyCents * 0.95), "2027-08-15", TODAY)).not.toMatchObject({ lateDays: 0 });
  });

  it("sin fecha, a menos de un mes, hoy mismo y con la fecha pasada", () => {
    expect(planDeadline(1_000, null, TODAY)).toEqual({ kind: "none" });
    expect(planDeadline(1_000, "2027-01-10", TODAY)).toEqual({ kind: "soon", daysLeft: 14 });
    expect(planDeadline(1_000, TODAY, TODAY)).toEqual({ kind: "soon", daysLeft: 0 });
    expect(planDeadline(1_000, "2026-12-15", TODAY)).toEqual({ kind: "past", daysLate: 12 });
  });
});

describe("avance de cada objetivo", () => {
  it("a mano: suma aportaciones y resta retiradas", () => {
    const view = viewsOf([goal("viaje", { contributions: contributions(["2026-10-01", 40_000], ["2026-11-01", 30_000], ["2026-12-01", -10_000]) })]).get("viaje");
    expect(view).toMatchObject({ source: { kind: "manual" }, celebrate: false, progress: { savedCents: 60_000, missingCents: 40_000, percent: 60, reached: false } });
  });

  it("superado: pasa del 100 %, no falta nada y se celebra una sola vez", () => {
    const contributed = { contributions: contributions(["2026-10-01", 125_000]) };
    const views = viewsOf([goal("nuevo", contributed), goal("celebrado", { ...contributed, celebratedAt: 1 })]);
    expect(views.get("nuevo")).toMatchObject({ celebrate: true, progress: { missingCents: 0, overCents: 25_000, percent: 125, reached: true, forecast: { kind: "reached" } } });
    expect(views.get("celebrado")?.celebrate).toBe(false);
  });

  it("con cuenta: su saldo de hoy hace de avance y lo futuro no cuenta", () => {
    const data = money([account("ahorro", 20_000)], [income("ahorro", "2026-11-01", 5_000), income("ahorro", "2027-01-15", 99_000)]);
    expect(viewsOf([goal("coche", { accountId: "ahorro" })], data).get("coche")).toMatchObject({
      source: { kind: "account", account: { balanceCents: 25_000, aheadMissingCents: 0 } },
      progress: { savedCents: 25_000, percent: 25 },
    });
  });

  it("dos objetivos en la misma cuenta no cuentan el mismo dinero, y el ritmo del segundo incluye al primero", () => {
    const goals = [
      goal("segundo", { accountId: "ahorro", targetCents: 60_000, deadline: "2027-12-27" }),
      goal("primero", { accountId: "ahorro", targetCents: 40_000, deadline: "2027-06-01" }),
    ];
    const views = viewsOf(goals, money([account("ahorro", 30_000)]));
    expect(views.get("primero")?.progress).toMatchObject({ savedCents: 30_000, missingCents: 10_000 });
    expect(views.get("segundo")).toMatchObject({
      source: { account: { aheadMissingCents: 10_000 } },
      // Le faltan 600 €, pero la cuenta tiene que crecer 700 € para llenar también el primero.
      progress: { savedCents: 0, missingCents: 60_000, plan: planDeadline(70_000, "2027-12-27", TODAY) },
    });
  });

  it("la fecha estimada con cuenta sale de cómo ha crecido, sin contar el saldo inicial", () => {
    // Abierta el 1 de junio con 700 €; en los últimos 180 días han entrado 180 €: 1 € al día, y faltan 120 €.
    const data = money([account("ahorro", 70_000)], [income("ahorro", "2026-08-01", 9_000), income("ahorro", "2026-10-01", 9_000)]);
    expect(viewsOf([goal("coche", { accountId: "ahorro" })], data).get("coche")?.progress?.forecast).toMatchObject({ kind: "date", days: 180, date: "2027-04-26" });
  });

  it("los movimientos anteriores al alta de la cuenta no convierten el saldo inicial en ritmo", () => {
    const data = money([account("ahorro", 70_000, { createdAt: at("2026-12-20") })], [income("ahorro", "2026-09-01", 1_000), income("ahorro", "2026-10-01", 1_000)]);
    expect(viewsOf([goal("coche", { accountId: "ahorro" })], data).get("coche")?.progress?.forecast).toMatchObject({ kind: "date", monthlyCents: 260 });
  });

  it("cuenta en negativo: 0 %, y para llegar hay que cubrir también lo que se debe", () => {
    const view = viewsOf([goal("coche", { accountId: "tarjeta", deadline: "2027-12-27" })], money([account("tarjeta", -20_000)])).get("coche");
    expect(view?.progress).toMatchObject({ savedCents: 0, missingCents: 100_000, percent: 0, reached: false, plan: planDeadline(120_000, "2027-12-27", TODAY) });
  });

  it("cuenta borrada: no se sabe cuánto hay, y no se enseña un 0 inventado", () => {
    expect(viewsOf([goal("coche", { accountId: "ya-no-existe" })]).get("coche")).toMatchObject({ source: { kind: "missing-account" }, progress: null, celebrate: false });
  });

  it("al archivar uno, su parte de la cuenta queda libre y él conserva lo que tenía", () => {
    const goals = [goal("viejo", { accountId: "ahorro", targetCents: 20_000, archived: { at: 1, savedCents: 20_000 } }), goal("nuevo", { accountId: "ahorro", targetCents: 30_000 })];
    const views = viewsOf(goals, money([account("ahorro", 25_000)]));
    expect(views.get("viejo")).toMatchObject({ archivedAt: 1, celebrate: false, progress: { savedCents: 20_000, percent: 100 } });
    expect(views.get("nuevo")?.progress?.savedCents).toBe(25_000);
  });

  it("cada uno en su moneda: las cuentas de una no se mezclan con las de otra, tampoco sin decimales", () => {
    const goals = [goal("yenes", { currency: "JPY", targetCents: 500, accountId: "jpy" }), goal("euros", { accountId: "eur" })];
    const views = viewsOf(goals, money([account("jpy", 250, { currency: "JPY" }), account("eur", 90_000)]));
    expect(views.get("yenes")).toMatchObject({ currency: "JPY", progress: { savedCents: 250, percent: 50 } });
    expect(views.get("euros")).toMatchObject({ currency: "EUR", progress: { savedCents: 90_000, percent: 90 } });
  });
});

describe("el más cercano", () => {
  it("primero por fecha, luego los que no la tienen por porcentaje, y al final los pasados, rotos y conseguidos", () => {
    const saved = (cents: number) => ({ contributions: contributions(["2026-12-01", cents]) });
    const goals = [
      goal("conseguido", saved(100_000)),
      goal("roto", { accountId: "nada" }),
      goal("pasado", { deadline: "2026-12-01", ...saved(90_000) }),
      goal("sin fecha 20", saved(20_000)),
      goal("sin fecha 80", saved(80_000)),
      goal("verano", { deadline: "2027-07-01", ...saved(50_000) }),
      goal("primavera", { deadline: "2027-04-01" }),
    ];
    expect([...viewsOf(goals).values()].sort(byNearest).map((v) => v.id)).toEqual(["primavera", "verano", "sin fecha 80", "sin fecha 20", "pasado", "roto", "conseguido"]);
  });
});
