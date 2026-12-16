import { describe, expect, it } from "vitest";
import { historyDates, monthChange, netWorthSeries } from "./net-worth";

const today = "2026-12-15";

describe("fechas del historial", () => {
  it("enseña al menos un mes aunque todo sea de hoy, con el cierre del mes pasado", () => {
    const dates = historyDates([today, null], today);
    expect(dates[0]).toBe("2026-11-15");
    expect(dates).toContain("2026-11-30");
    expect(dates.at(-1)).toBe(today);
    expect(dates).toEqual([...new Set(dates)].sort());
  });

  it("empieza en el primer dato y como mucho hace un año", () => {
    expect(historyDates(["2026-06-01"], today)[0]).toBe("2026-06-01");
    const year = historyDates(["2019-01-01"], today);
    expect(year[0]).toBe("2025-12-15");
    expect(year.length).toBeLessThanOrEqual(54);
  });
});

describe("serie del patrimonio", () => {
  const accounts = [
    { date: "2026-11-15", valueCents: 1000 },
    { date: "2026-11-30", valueCents: 1000 },
    { date: today, valueCents: 1790 },
  ];

  it("suma la última inversión conocida y las carteras, y termina en el total en vivo", () => {
    const series = netWorthSeries({
      accounts,
      investments: [
        { date: "2026-11-20", valueCents: 30 },
        { date: "2026-12-01", valueCents: 99 },
      ],
      walletsCents: 100,
      totalCents: 1918,
    });
    expect(series.map((p) => p.valueCents)).toEqual([1100, 1130, 1918]);
    expect(monthChange(series, today)).toEqual({ cents: 788, ratio: 788 / 1130 });
  });

  it("no da porcentaje si se partía de cero o de deuda", () => {
    const flat = accounts.map((p) => ({ ...p, valueCents: 0 }));
    const series = netWorthSeries({ accounts: flat, investments: [], walletsCents: 0, totalCents: 500 });
    expect(monthChange(series, today)).toEqual({ cents: 500, ratio: null });
  });
});
