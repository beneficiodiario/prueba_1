import { afterEach, describe, expect, it, vi } from "vitest";
import { formatMoney, parseAmountToCents, toCents } from "@/lib/money";
import {
  addDays,
  addMonths,
  currentTimeOn,
  APP_TIME_ZONE,
  dateInTimeZone,
  daysBetween,
  endOfMonth,
  formatRelativeDay,
  isISODate,
  periodRange,
  todayISO,
} from "@/lib/dates";
import { monthRange, resolvePeriod, shiftMonth } from "./period";

describe("parseAmountToCents con entradas hostiles", () => {
  it.each([
    ["12,5", 1250],
    ["12.5", 1250],
    ["1.234", 123400],
    ["1,234", 123400],
    ["0,125", 13],
    ["1.000.000,00", 100000000],
    ["1,000,000.00", 100000000],
    ["1 234,56", 123456],
    ["1 234,56", 123456],
    ["12 €", 1200],
    ["€12", 1200],
    ["€ -12,50", -1250],
    ["-€12", -1200],
    ["EUR 12", 1200],
    ["R$ 9,90", 990],
    ["１２,５", 1250],
    [",5", 50],
    ["5,", 500],
  ])("%s → %s", (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected);
  });

  it.each(["0,1+0,2", "1e5", "1E5", "1.2.3", "1,2,3", "12abc34", "--5", "5-", "1.234,5.6", "1,23,456", "", "   ", "€", "-", "Infinity", "NaN", "0x10", "99999999999999999999"])(
    "%j → null",
    (input) => {
      expect(parseAmountToCents(input)).toBeNull();
    },
  );

  it("no devuelve -0 y respeta las monedas sin decimales", () => {
    expect(Object.is(parseAmountToCents("-0"), 0)).toBe(true);
    expect(parseAmountToCents("1.500", "JPY")).toBe(1500);
    expect(parseAmountToCents("12,4", "JPY")).toBe(12);
  });
});

describe("toCents", () => {
  it("redondea la mitad lejos de cero, también con flotantes engañosos", () => {
    expect(toCents(1.005)).toBe(101);
    expect(toCents(-1.005)).toBe(-101);
    expect(toCents(0.285)).toBe(29);
    expect(toCents(1.255)).toBe(126);
    expect(toCents(8.675)).toBe(868);
    expect(toCents(1000.005)).toBe(100001);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1e-7)).toBe(0);
    expect(Object.is(toCents(-0.001), 0)).toBe(true);
    expect(toCents(123.5, "JPY")).toBe(124);
  });

  it("coincide con el redondeo exacto en decimal (propiedad aleatoria)", () => {
    for (let i = 0; i < 2000; i++) {
      const euros = Math.floor(Math.random() * 1_000_000);
      const mills = Math.floor(Math.random() * 1000); // tres decimales
      const text = `${euros}.${String(mills).padStart(3, "0")}`;
      const exact = euros * 100 + Math.floor(mills / 10) + (mills % 10 >= 5 ? 1 : 0);
      expect(toCents(Number(text))).toBe(exact);
    }
  });
});

describe("formatMoney", () => {
  it("no muestra -0", () => {
    expect(formatMoney(-0)).toBe(formatMoney(0));
    expect(formatMoney(-0, "EUR", { signed: true })).toBe(formatMoney(0, "EUR", { signed: true }));
  });
  it("formatea millones y monedas sin decimales", () => {
    expect(formatMoney(123456789)).toMatch(/^1\.234\.567,89\s€$/);
    expect(formatMoney(1500, "JPY")).toMatch(/1\.500/);
    expect(formatMoney(-1250, "USD")).toMatch(/^-12,50\sUS\$$/);
  });
});

describe("fechas en los límites", () => {
  it("meses, años y bisiestos", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(endOfMonth("2024-02-10")).toBe("2024-02-29");
    expect(endOfMonth("2100-02-10")).toBe("2100-02-28");
    expect(endOfMonth("2000-02-10")).toBe("2000-02-29");
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(periodRange("last-month", "2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodRange("last-12", "2026-02-28")).toEqual({ from: "2025-03-01", to: "2026-02-28" });
    expect(periodRange("this-year", "2026-07-01")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });

  it("cambios de hora (DST) no desplazan días", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(formatRelativeDay("2026-03-29", "2026-03-30")).toBe("Ayer");
  });

  it("isISODate rechaza fechas imposibles", () => {
    expect(isISODate("2026-02-29")).toBe(false);
    expect(isISODate("2024-02-29")).toBe(true);
    expect(isISODate("2026-13-01")).toBe(false);
    expect(isISODate("0099-01-01")).toBe(false);
  });
});

describe("hora propuesta al apuntar", () => {
  it("es la del reloj solo si en él es ese día; de otro día no se sabe", () => {
    const now = new Date(2026, 2, 9, 8, 5);
    expect(currentTimeOn("2026-03-09", now)).toBe("08:05");
    expect(currentTimeOn("2026-03-08", now)).toBeNull();
    // En Canarias aún es el 9 cuando en Madrid ya es el 10: se deja sin hora.
    expect(currentTimeOn("2026-03-10", new Date(2026, 2, 9, 23, 30))).toBeNull();
  });
});

describe("todayISO usa el huso de la app, no el del servidor", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("por defecto Europe/Madrid", () => {
    expect(APP_TIME_ZONE).toBe("Europe/Madrid");
  });

  it("a las 00:30 en España con el servidor en UTC ya es el día siguiente", () => {
    vi.useFakeTimers();
    // 23:30 UTC del 1 de marzo = 00:30 del 2 de marzo en Madrid (invierno, UTC+1).
    vi.setSystemTime(new Date("2026-03-01T23:30:00Z"));
    expect(todayISO()).toBe("2026-03-02");
    expect(todayISO("UTC")).toBe("2026-03-01");
    // Verano (UTC+2): 22:30 UTC del 31 de julio = 00:30 del 1 de agosto.
    vi.setSystemTime(new Date("2026-07-31T22:30:00Z"));
    expect(todayISO()).toBe("2026-08-01");
    expect(resolvePeriod({}, todayISO())).toMatchObject({ from: "2026-08-01", to: "2026-08-31", month: "2026-08" });
    // Nochevieja: cambia también el año.
    vi.setSystemTime(new Date("2026-12-31T23:15:00Z"));
    expect(todayISO()).toBe("2027-01-01");
    expect(periodRange("this-year", todayISO())).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });

  it("dateInTimeZone cubre husos con media hora y antes de UTC", () => {
    const instant = new Date("2026-06-15T20:00:00Z");
    expect(dateInTimeZone(instant, "Asia/Kolkata")).toBe("2026-06-16");
    expect(dateInTimeZone(instant, "America/Los_Angeles")).toBe("2026-06-15");
    expect(dateInTimeZone(instant, "Atlantic/Canary")).toBe("2026-06-15");
  });
});
