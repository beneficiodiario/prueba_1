import { describe, expect, it } from "vitest";
import type { RecurringExpense } from "@/lib/db/schema";
import {
  chargeAmount,
  dueAmount,
  isAutomatic,
  isChargedOn,
  isFinished,
  isIncome,
  isOpen,
  monthlyEquivalent,
  nextCharge,
  overdueCharges,
  remainingPayments,
  sinceAfterReschedule,
  summarize,
  totalPayments,
  upcomingCharges,
  withEntry,
} from "./calc";
import { datesFrom, type Schedule } from "./schedule";

const row = (extra: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: "r1",
  userId: "u",
  name: "Prueba",
  kind: "subscription",
  monthlyCents: 1000,
  currency: "EUR",
  chargeDay: 5,
  startDate: "2026-01-05",
  endDate: null,
  pendingCents: null,
  annualRate: null,
  categoryId: "suscripciones",
  note: null,
  lastPaidMonth: null,
  mode: "ask",
  since: "2026-01-01",
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});

const take = (schedule: Schedule, from: string, n: number) => {
  const out: string[] = [];
  for (const date of datesFrom(schedule, from)) if (out.push(date) === n) break;
  return out;
};
const dates = (list: { date: string }[]) => list.map((c) => c.date);

describe("fechas", () => {
  const plan = (extra: Partial<Schedule> = {}): Schedule => ({ chargeDay: 31, startDate: "2027-01-31", endDate: null, since: "2027-01-01", ...extra });

  it("el día 31 se ajusta a cada mes y vuelve a ser 31", () => {
    expect(take(plan(), "2027-01-01", 5)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });

  it("febrero de un año bisiesto", () => {
    expect(take(plan({ startDate: "2028-01-31" }), "2028-02-01", 2)).toEqual(["2028-02-29", "2028-03-31"]);
    // Cada 29 de febrero: el 28 los años normales y otra vez el 29 en el siguiente bisiesto.
    const yearly = plan({ chargeDay: 29, startDate: "2028-02-29", frequency: { unit: "month", every: 12 } });
    expect(take(yearly, "2028-01-01", 5)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
    // 2100 no es bisiesto.
    expect(take(yearly, "2100-01-01", 1)).toEqual(["2100-02-28"]);
  });

  it("cada N meses cuenta desde el primero, también al cruzar el año", () => {
    const quarterly = plan({ chargeDay: 30, startDate: "2026-11-30", frequency: { unit: "month", every: 3 } });
    expect(take(quarterly, "2026-01-01", 4)).toEqual(["2026-11-30", "2027-02-28", "2027-05-30", "2027-08-30"]);
    expect(take(quarterly, "2027-03-01", 1)).toEqual(["2027-05-30"]);
    expect(take(plan({ chargeDay: 15, startDate: "2026-10-15", frequency: { unit: "month", every: 5 } }), "2026-10-16", 2)).toEqual(["2027-03-15", "2027-08-15"]);
  });

  it("por semanas cae siempre en el mismo día, también con el cambio de hora", () => {
    // En España la hora cambia el 28 de marzo y el 31 de octubre de 2027.
    const weekly = plan({ startDate: "2027-03-21", frequency: { unit: "week", every: 1 } });
    expect(take(weekly, "2027-03-21", 3)).toEqual(["2027-03-21", "2027-03-28", "2027-04-04"]);
    expect(take(weekly, "2027-10-24", 3)).toEqual(["2027-10-24", "2027-10-31", "2027-11-07"]);
    const biweekly = plan({ startDate: "2026-12-25", frequency: { unit: "week", every: 2 } });
    expect(take(biweekly, "2026-12-26", 3)).toEqual(["2027-01-08", "2027-01-22", "2027-02-05"]);
  });

  it("no pasa de la fecha de fin, que cuenta, ni empieza antes de la de inicio", () => {
    expect(take(plan({ endDate: "2027-03-31" }), "2027-01-01", 9)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(take(plan({ endDate: "2027-03-30" }), "2027-01-01", 9)).toEqual(["2027-01-31", "2027-02-28"]);
    expect(take(plan({ chargeDay: 5, startDate: "2027-01-10" }), "2027-01-01", 1)).toEqual(["2027-02-05"]);
    // Los anteriores a poder elegir la frecuencia contaban el mes entero.
    expect(take(plan({ chargeDay: 5, startDate: "2027-01-10", since: undefined }), "2027-01-01", 1)).toEqual(["2027-01-05"]);
  });

  it("una fecha de fin disparatada no hace trabajar de más", () => {
    expect([...datesFrom(plan({ startDate: "2027-01-01", endDate: "9999-12-31", frequency: { unit: "week", every: 1 } }), "2027-01-01")].at(-1)! < "2200-01-01").toBe(true);
  });
});

describe("qué falta por decidir", () => {
  it("uno anterior a poder elegir nunca se apunta solo ni reclama meses pasados", () => {
    const old = row({ mode: undefined, since: undefined, autoFrom: undefined, startDate: "2020-01-01" });
    expect(dates(overdueCharges(old, "2026-12-20"))).toEqual(["2026-12-05"]);
    expect(isAutomatic(old, "2026-12-05")).toBe(false);
    expect(nextCharge({ ...old, lastPaidMonth: "2026-12" }, "2026-12-20")).toBe("2027-01-05");
  });

  it("los atrasos tienen tope: tres meses", () => {
    expect(dates(overdueCharges(row(), "2026-12-20"))).toEqual(["2026-10-05", "2026-11-05", "2026-12-05"]);
    const weekly = row({ frequency: { unit: "week", every: 1 } });
    expect(overdueCharges(weekly, "2026-12-20")).toHaveLength(13);
  });

  it("lo apuntado y lo saltado no vuelven a salir; lo deshecho, sí", () => {
    const decided = row({
      log: [
        { date: "2026-10-05", status: "posted" },
        { date: "2026-11-05", status: "skipped" },
        { date: "2027-01-05", status: "skipped" },
      ],
    });
    expect(dates(upcomingCharges(decided, "2026-12-20", "2027-02-28"))).toEqual(["2026-12-05", "2027-02-05"]);
    const undone = { ...decided, log: [{ date: "2026-08-05", status: "reopened" as const }, ...(decided.log ?? [])] };
    expect(dates(overdueCharges(undone, "2026-12-20"))).toEqual(["2026-08-05", "2026-12-05"]);
    expect(isOpen(undone, "2026-08-05", "2026-12-20")).toBe(true);
    expect(isOpen(undone, "2026-10-05", "2026-12-20")).toBe(false);
    expect(isOpen(undone, "2026-12-06", "2026-12-20")).toBe(false);
  });

  it("solo se apunta solo desde que se eligió, y nunca algo que se deshizo", () => {
    const auto = row({ mode: "auto", autoFrom: "2026-12-01", log: [{ date: "2027-01-05", status: "reopened" }] });
    expect(["2026-11-05", "2026-12-05", "2027-01-05", "2027-02-05"].map((d) => isAutomatic(auto, d))).toEqual([false, true, false, true]);
  });

  it("en pausa no toca nada, y sigue sin estar terminado", () => {
    const paused = row({ pausedOn: "2026-12-10" });
    expect(nextCharge(paused, "2026-12-20")).toBeNull();
    expect(isFinished(paused, "2026-12-20")).toBe(false);
    expect(isChargedOn(paused, "2027-01-05")).toBe(false);
  });

  it("no está terminado mientras quede algo por confirmar", () => {
    const ended = row({ endDate: "2026-11-30" });
    expect(isFinished(ended, "2026-12-20")).toBe(false);
    const log = ["2026-10-05", "2026-11-05"].map((date) => ({ date, status: "posted" as const }));
    expect(isFinished({ ...ended, log }, "2026-12-20")).toBe(true);
  });

  it("al cambiar el día no se pide dos veces el mismo mes", () => {
    const before = row({ log: [{ date: "2026-12-05", status: "posted" }] });
    const moved = { ...before, chargeDay: 28 };
    const since = sinceAfterReschedule(before, moved, "2026-12-20");
    expect(nextCharge({ ...moved, since }, "2026-12-20")).toBe("2027-01-28");
    // Sin cambiar fechas, lo pendiente de antes sigue pendiente.
    expect(sinceAfterReschedule(before, { ...before, monthlyCents: 5 }, "2026-12-20")).toBe("2026-01-01");
    // Otra frecuencia cuenta desde hoy.
    const weekly = { ...row(), frequency: { unit: "week" as const, every: 1 } };
    expect(sinceAfterReschedule(row(), weekly, "2026-12-20")).toBe("2026-12-20");
  });

  it("recortar el registro nunca resucita algo que aún podría tocar", () => {
    const weekly = row({ frequency: { unit: "week", every: 1 }, startDate: "2024-01-01", since: "2024-01-01" });
    let log = weekly.log;
    for (const date of datesFrom(weekly, "2024-01-01")) {
      if (date > "2026-12-20") break;
      log = withEntry(log, date, { date, status: "posted" }, date);
    }
    expect(log!.length).toBeLessThan(60);
    expect(overdueCharges({ ...weekly, log }, "2026-12-20")).toEqual([]);
  });
});

describe("importes", () => {
  it("reparte entre meses lo que no es de cada mes", () => {
    expect(monthlyEquivalent(12000, { unit: "month", every: 12 })).toBe(1000);
    expect(monthlyEquivalent(1000, { unit: "week", every: 1 })).toBe(4348);
    const yearly = row({ monthlyCents: 1000, amountCents: 12000, frequency: { unit: "month", every: 12 } });
    expect(chargeAmount(yearly)).toBe(12000);
    expect(chargeAmount(row())).toBe(1000);
  });

  it("la última cuota de una deuda es solo lo que falta, y ahí se para", () => {
    const loan = row({ kind: "loan", monthlyCents: 10000, pendingCents: 25000, annualRate: 0, since: "2026-12-01" });
    expect(upcomingCharges(loan, "2026-12-01", "2027-12-31")).toEqual([
      { date: "2026-12-05", amountCents: 10000 },
      { date: "2027-01-05", amountCents: 10000 },
      { date: "2027-02-05", amountCents: 5000 },
    ]);
    // Con intereses, la última los incluye: 50 € al 12 % son 0,50 € del mes.
    expect(dueAmount({ ...loan, pendingCents: 5000, annualRate: 0.12 })).toBe(5050);
    expect(isFinished({ ...loan, pendingCents: 0 }, "2026-12-01")).toBe(true);
  });

  it("cuenta las cuotas que quedan y las que hay en total", () => {
    const fixed = row({ endDate: "2026-12-31", since: "2026-01-01", log: [{ date: "2026-10-05", status: "posted" }] });
    expect(totalPayments(fixed)).toBe(12);
    expect(remainingPayments(fixed, "2026-10-06")).toBe(4);
    expect(remainingPayments(row(), "2026-10-06")).toBeNull();
  });

  it("los ingresos no cuentan como gasto", () => {
    const salary = row({ kind: "salary", monthlyCents: 200000, since: "2026-12-01" });
    expect(isIncome(salary)).toBe(true);
    const totals = summarize([row({ since: "2026-12-01" }), salary, row({ pausedOn: "2026-12-01", kind: "loan", pendingCents: 700 })], "2026-12-20");
    expect(totals).toMatchObject({ activeCount: 2, monthlyCents: 1000, yearlyCents: 12000, incomeMonthlyCents: 200000, pendingThisMonthCents: 1000, pendingThisMonthCount: 1, debtCents: 700 });
  });
});
