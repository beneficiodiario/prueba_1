import { describe, expect, it } from "vitest";
import { paymentsToAmortize } from "@/features/recurring/calc";
import { form721Result, type Form721Input } from "./form721";
import { amortize, comparePrepayment, monthlyPayment, type Loan, type Prepayment } from "./mortgage";
import { parseShortDecimal, parseUnits } from "./numbers";
import { checkRebuyWindow, fifoReport, parsePastedTrades, readTrades, type HoldingKind, type TradeDraft } from "./trades";

/** Las cifras esperadas salen de cuentas hechas aparte (a mano o con decimales exactos), no de este código. */

const euros = (value: number) => Math.round(value * 100);

describe("hipoteca", () => {
  const loan: Loan = { principalCents: euros(150_000), rate: 0.03, months: 300 };
  const extra = (amount: number, afterMonths: number, mode: Prepayment["mode"]): Prepayment => ({ amountCents: euros(amount), afterMonths, mode });

  it("cuadra un préstamo pequeño hecho a mano: 1.200 € al 12 % en 3 meses", () => {
    // Mes 1: 12,00 de intereses y 396,03 de capital. Mes 2: 8,04 y 399,99. Mes 3: 4,04 y los 403,98 que quedan.
    const plan = amortize({ principalCents: euros(1200), rate: 0.12, months: 3 });
    expect(plan.monthlyCents).toBe(euros(408.03));
    expect(plan.interestCents).toBe(euros(24.08));
    expect(plan.years).toEqual([{ year: 1, interestCents: euros(24.08), principalCents: euros(1200), prepaidCents: 0, pendingCents: 0 }]);
  });

  it("150.000 € al 3 % en 25 años", () => {
    const plan = amortize(loan);
    expect(plan.monthlyCents).toBe(euros(711.32));
    expect(plan.months).toBe(300);
    expect(plan.interestCents).toBe(euros(63_394.69));
    expect(plan.years).toHaveLength(25);
    expect(plan.years[0]).toEqual({ year: 1, interestCents: euros(4444.03), principalCents: euros(4091.81), prepaidCents: 0, pendingCents: euros(145_908.19) });
    expect(plan.years.at(-1)?.pendingCents).toBe(0);
    expect(paymentsToAmortize(loan.principalCents, plan.monthlyCents, loan.rate)).toBeGreaterThanOrEqual(300);
  });

  it("al 0 % se devuelve solo lo prestado", () => {
    const plan = amortize({ ...loan, rate: 0 });
    expect(plan.monthlyCents).toBe(euros(500));
    expect(plan.months).toBe(300);
    expect(plan.interestCents).toBe(0);
    // 1.000 € en 36 meses no da un número exacto: la última cuota recoge la diferencia.
    const uneven = amortize({ principalCents: euros(1000), rate: 0, months: 36 });
    expect(uneven.monthlyCents).toBe(euros(27.78));
    expect(uneven.years.reduce((sum, y) => sum + y.principalCents, 0)).toBe(euros(1000));
    expect(uneven.years.at(-1)?.principalCents).toBe(euros(333.28));
  });

  it("adelantar 20.000 € a los 5 años: menos plazo o menos cuota", () => {
    const term = comparePrepayment(loan, extra(20_000, 60, "term"));
    expect(term.plan).toMatchObject({ months: 252, interestCents: euros(49_085.79), monthlyAfterCents: euros(711.32), prepaidCents: euros(20_000) });
    expect(term.savedCents).toBe(euros(63_394.69 - 49_085.79));
    expect(term.monthsSaved).toBe(48);
    const payment = comparePrepayment(loan, extra(20_000, 60, "payment"));
    expect(payment.plan).toMatchObject({ months: 300, interestCents: euros(56_774.02), monthlyCents: euros(711.32), monthlyAfterCents: euros(600.4) });
    expect(payment.monthsSaved).toBe(0);
    expect(payment.savedCents).toBeLessThan(term.savedCents);
    // El año del adelanto lo lleva aparte de las cuotas.
    expect(term.plan.years[5].prepaidCents).toBe(euros(20_000));
    expect(term.plan.years[4].prepaidCents).toBe(0);
  });

  it("adelantar ahora mismo cuenta desde la primera cuota", () => {
    expect(comparePrepayment(loan, extra(20_000, 0, "term")).plan).toMatchObject({ months: 245, interestCents: euros(43_909.23) });
  });

  it("adelantarlo todo termina la hipoteca, sin pasar de lo que se debe", () => {
    for (const mode of ["term", "payment"] as const) {
      const { plan, monthsSaved, feeCents, savedCents } = comparePrepayment(loan, extra(999_999, 60, mode), 0.02);
      expect(plan).toMatchObject({ months: 60, interestCents: euros(20_937.2), monthlyAfterCents: 0, prepaidCents: euros(128_258) });
      expect(plan.years.at(-1)).toMatchObject({ year: 6, principalCents: 0, pendingCents: 0, prepaidCents: euros(128_258) });
      expect(monthsSaved).toBe(240);
      expect(feeCents).toBe(euros(2565.16));
      expect(savedCents).toBe(euros(63_394.69 - 20_937.2 - 2565.16));
    }
    const atOnce = comparePrepayment(loan, extra(150_000, 0, "term")).plan;
    expect(atOnce).toMatchObject({ months: 0, interestCents: 0, monthlyAfterCents: 0 });
  });

  it("al 0 % adelantar no ahorra intereses, solo tiempo o cuota", () => {
    const free: Loan = { principalCents: euros(100_000), rate: 0, months: 240 };
    expect(comparePrepayment(free, extra(10_000, 12, "term"))).toMatchObject({ savedCents: 0, monthsSaved: 24 });
    expect(comparePrepayment(free, extra(10_000, 12, "payment")).plan.monthlyAfterCents).toBe(euros(372.81));
  });

  it("el capital devuelto siempre suma lo prestado, también con importes y tipos raros", () => {
    for (const rate of [0, 0.0001, 0.0199, 0.0725, 0.3]) {
      for (const [principal, months] of [[1, 12], [99_999.99, 7], [350_000, 480]]) {
        const odd: Loan = { principalCents: euros(principal), rate, months };
        for (const prepayment of [undefined, extra(principal / 3, 3, "term"), extra(principal / 3, 3, "payment")]) {
          const plan = amortize(odd, prepayment);
          expect(plan.years.reduce((sum, y) => sum + y.principalCents + y.prepaidCents, 0)).toBe(odd.principalCents);
          expect(plan.months).toBeLessThanOrEqual(months);
          expect(plan.years.reduce((sum, y) => sum + y.interestCents, 0)).toBe(plan.interestCents);
        }
      }
    }
    expect(monthlyPayment({ principalCents: 1, rate: 0, months: 600 })).toBe(1);
  });
});

describe("modelo 721", () => {
  const result = (input: Partial<Form721Input>) => form721Result({ abroadCents: 0, lastDeclaredCents: null, gaveUpDeclared: false, ...input });

  it("la primera vez hay que superar 50.000 €: justo en el límite no toca", () => {
    expect(result({ abroadCents: euros(49_999.99) }).reasons).toEqual([]);
    expect(result({ abroadCents: euros(50_000) })).toEqual({ reasons: [], repeat: false, limitCents: euros(50_000), marginCents: 0 });
    expect(result({ abroadCents: euros(50_000.01) }).reasons).toEqual(["threshold"]);
    expect(result({ abroadCents: euros(38_000) }).marginCents).toBe(euros(12_000));
  });

  it("después, solo si sube más de 20.000 € sobre lo último declarado", () => {
    const lastDeclaredCents = euros(60_000);
    expect(result({ abroadCents: euros(80_000), lastDeclaredCents })).toEqual({ reasons: [], repeat: true, limitCents: euros(80_000), marginCents: 0 });
    expect(result({ abroadCents: euros(80_000.01), lastDeclaredCents }).reasons).toEqual(["increase"]);
    // Bajar del límite general no obliga a nada si se conserva lo declarado.
    expect(result({ abroadCents: euros(30_000), lastDeclaredCents }).reasons).toEqual([]);
  });

  it("dejar de tener algo declarado obliga aunque el valor sea bajo", () => {
    const lastDeclaredCents = euros(60_000);
    expect(result({ abroadCents: euros(30_000), lastDeclaredCents, gaveUpDeclared: true }).reasons).toEqual(["gone"]);
    expect(result({ abroadCents: 0, lastDeclaredCents }).reasons).toEqual(["gone"]);
    expect(result({ abroadCents: euros(90_000), lastDeclaredCents, gaveUpDeclared: true }).reasons).toEqual(["increase", "gone"]);
    // Sin declaración anterior no hay nada que comunicar.
    expect(result({ abroadCents: 0, gaveUpDeclared: true }).reasons).toEqual([]);
  });

  it("una declaración anterior que no era obligatoria no cambia el límite", () => {
    expect(result({ abroadCents: euros(45_000), lastDeclaredCents: euros(20_000) })).toMatchObject({ reasons: [], repeat: false });
    expect(result({ abroadCents: euros(55_000), lastDeclaredCents: euros(50_000) })).toMatchObject({ reasons: ["threshold"], repeat: false });
  });
});

describe("números escritos a mano", () => {
  it("porcentajes y años, con coma o con punto", () => {
    expect(["3,25", "3.25 %", "0", " 25 ", ",5"].map(parseShortDecimal)).toEqual([3.25, 3.25, 0, 25, 0.5]);
    for (const bad of ["", "-1", "1,2,3", "abc", "1e3", "3%x"]) expect(parseShortDecimal(bad), bad).toBeNull();
  });

  it("unidades: pregunta cuando no se sabe si el separador es de miles", () => {
    expect(["0,00213", "0.5", "1234", "1.234,5", "1,234.5", "1.234.567", "12,3456"].map((text) => parseUnits(text, "es"))).toEqual([0.00213, 0.5, 1234, 1234.5, 1234.5, 1_234_567, 12.3456]);
    expect([parseUnits("1.234", "es"), parseUnits("1,234", "es")]).toEqual(["ambiguous", 1.234]);
    expect([parseUnits("1,234", "en"), parseUnits("1.234", "en")]).toEqual(["ambiguous", 1.234]);
    expect(parseUnits("0.125", "es")).toBe(0.125);
    for (const bad of ["", "0", "-1", "1e5", "1.23.4", "x", ","]) expect(parseUnits(bad, "es"), bad).toBeNull();
  });
});

describe("ganancias por FIFO", () => {
  const TODAY = "2026-12-27";
  let next = 0;
  const trade = (date: string, side: TradeDraft["side"], units: string, amount: number, fee: number | null = null): TradeDraft => ({
    id: `t${++next}`,
    date,
    side,
    units,
    amountCents: euros(amount),
    feeCents: fee === null ? null : euros(fee),
  });
  const read = (rows: TradeDraft[]) => {
    const { ops, errors } = readTrades(rows, "es");
    expect(errors.size).toBe(0);
    return ops;
  };
  const report = (rows: TradeDraft[], kind: HoldingKind = "listed", today = TODAY) => fifoReport(read(rows), kind, today);
  const rebuyOf = (rows: TradeDraft[], kind: HoldingKind = "listed", today = TODAY) => report(rows, kind, today).years.flatMap((y) => y.sales).map((s) => s.rebuy);

  it("reparte la venta en lotes y cuenta las comisiones", () => {
    // Primer lote: 1.000 + 10. Del segundo, la mitad de 1.500 + 15. Cobrado: 2.400 - 12.
    const { years, openUnits, openCostCents } = report([
      trade("2025-06-10", "sell", "15", 2400, 12),
      trade("2024-01-10", "buy", "10", 1000, 10),
      trade("2024-03-05", "buy", "10", 1500, 15),
    ]);
    expect(years).toHaveLength(1);
    const [sale] = years[0].sales;
    expect(sale.lots.map((lot) => [lot.date, lot.units, lot.costCents])).toEqual([
      ["2024-01-10", 10, euros(1010)],
      ["2024-03-05", 5, euros(757.5)],
    ]);
    expect([sale.proceedsCents, sale.costCents, sale.gainCents, sale.missingUnits]).toEqual([euros(2388), euros(1767.5), euros(620.5), 0]);
    expect([openUnits, openCostCents]).toEqual([5, euros(757.5)]);
  });

  it("si faltan compras, lo dice y cuenta esas unidades a coste cero", () => {
    const [year] = report([trade("2025-01-10", "buy", "5", 500), trade("2025-02-10", "sell", "8", 960)]).years;
    expect(year.sales[0]).toMatchObject({ missingUnits: 3, costCents: euros(500), gainCents: euros(460) });
    const [alone] = report([trade("2025-02-10", "sell", "2", 100)]).years;
    expect(alone.sales[0]).toMatchObject({ missingUnits: 2, costCents: 0, gainCents: euros(100), lots: [] });
  });

  it("agrupa por año, con el más reciente delante", () => {
    const { years } = report([trade("2024-01-10", "buy", "10", 1000), trade("2024-05-10", "sell", "4", 500), trade("2025-05-10", "sell", "6", 500)]);
    expect(years.map((y) => [y.year, y.gainCents])).toEqual([["2025", euros(-100)], ["2024", euros(100)]]);
  });

  describe("norma de recompra", () => {
    const old = () => trade("2024-02-01", "buy", "100", 1000);
    const loss = () => trade("2025-10-01", "sell", "100", 700);

    it("cuenta lo comprado en los dos meses siguientes, el último día incluido", () => {
      expect(rebuyOf([old(), loss(), trade("2025-11-15", "buy", "60", 450)])).toEqual([{ units: 60, openUntil: null }]);
      expect(rebuyOf([old(), loss(), trade("2025-12-01", "buy", "60", 450)])[0].units).toBe(60);
      expect(rebuyOf([old(), loss(), trade("2025-12-02", "buy", "60", 450)])[0].units).toBe(0);
      // Nunca más unidades que las vendidas.
      expect(rebuyOf([old(), loss(), trade("2025-11-15", "buy", "300", 2000)])[0].units).toBe(100);
    });

    it("cuenta lo comprado en los dos meses anteriores que sigue en cartera", () => {
      expect(rebuyOf([old(), trade("2025-09-10", "buy", "50", 400), loss()])[0].units).toBe(50);
      expect(rebuyOf([old(), trade("2025-09-10", "buy", "50", 400), trade("2025-10-01", "sell", "120", 800)])[0].units).toBe(30);
      expect(rebuyOf([old(), trade("2025-07-31", "buy", "50", 400), loss()])[0].units).toBe(0);
    });

    it("no se aplica a la primera compra: vender parte de lo recién comprado", () => {
      expect(rebuyOf([trade("2025-09-01", "buy", "100", 1000), trade("2025-10-01", "sell", "50", 300)])[0].units).toBe(0);
      expect(rebuyOf([trade("2025-09-01", "buy", "50", 500), trade("2025-09-05", "buy", "50", 500), trade("2025-10-01", "sell", "50", 300)])[0].units).toBe(50);
    });

    it("si lo recomprado se vende el mismo año, la pérdida ya cuenta; si se compró en enero, no", () => {
      expect(rebuyOf([old(), loss(), trade("2025-11-15", "buy", "60", 450), trade("2025-12-10", "sell", "60", 500)])[0].units).toBe(0);
      expect(rebuyOf([old(), trade("2025-12-20", "sell", "100", 700), trade("2026-01-10", "buy", "40", 300), trade("2026-03-10", "sell", "40", 310)]).at(-1)?.units).toBe(40);
    });

    it("solo mira las pérdidas, y avisa de hasta cuándo sigue abierto el plazo", () => {
      expect(rebuyOf([old(), trade("2025-10-01", "sell", "100", 1200), trade("2025-11-01", "buy", "100", 900)])).toEqual([{ units: 0, openUntil: null }]);
      expect(rebuyOf([old(), trade("2026-12-01", "sell", "100", 700)])).toEqual([{ units: 0, openUntil: "2027-02-01" }]);
      expect(rebuyOf([old(), loss()])).toEqual([{ units: 0, openUntil: null }]);
    });

    it("lo que no cotiza en la UE tiene un año, y en cripto solo se miran las compras posteriores", () => {
      const later = trade("2026-08-01", "buy", "20", 150);
      expect(rebuyOf([old(), loss(), later], "listed")[0].units).toBe(0);
      expect(rebuyOf([old(), loss(), later], "unlisted")[0].units).toBe(20);
      expect(rebuyOf([old(), loss(), later], "crypto")[0].units).toBe(20);
      const before = trade("2025-09-10", "buy", "50", 400);
      expect(rebuyOf([old(), before, loss()], "crypto")[0].units).toBe(0);
      expect(checkRebuyWindow("crypto", { ...report([old(), loss()]).years[0].sales[0], gainCents: 0 }, [], TODAY).units).toBe(0);
    });
  });

  it("señala qué falta en cada fila y deja pasar las vacías", () => {
    const blank: TradeDraft = { id: "blank", date: "", side: "buy", units: "", amountCents: null, feeCents: null };
    const { ops, errors } = readTrades(
      [blank, { ...blank, id: "half", units: "1.234" }, { ...blank, id: "fee", side: "sell", date: "2025-01-01", units: "1", amountCents: 100, feeCents: 200 }, trade("2025-01-01", "buy", "1", 5)],
      "es",
    );
    expect(ops).toHaveLength(1);
    expect(Object.fromEntries(errors)).toEqual({ half: { date: "missing", units: "ambiguous", amount: "missing" }, fee: { fee: "fee-too-high" } });
  });

  it("lee lo pegado de una hoja de cálculo, un CSV o separado por espacios", () => {
    const expected = [
      { date: "2024-01-10", side: "buy", units: "0,5", amountCents: euros(12_000.5), feeCents: euros(10) },
      { date: "2025-06-10", side: "sell", units: "0,25", amountCents: euros(9000), feeCents: null },
    ];
    const sheet = "Fecha\tTipo\tUnidades\tImporte\tComisión\n10/01/2024\tCompra\t0,5\t12.000,50 €\t10\n10/06/2025\tVenta\t0,25\t9000\t\n";
    const csv = "2024-01-10 12:33;buy;0,5;-12000,50;10\r\n2025-06-10;SELL;0,25;9000;";
    const spaced = "\n10/01/24  c  0,5  12000,50  10\n\n10-6-2025 v 0,25 9000";
    for (const text of [sheet, csv, spaced]) expect(parsePastedTrades(text, "es")).toEqual({ trades: expected, problems: [] });
  });

  it("dice qué línea no entiende y por qué, sin adivinar", () => {
    const text = ["10/01/2024;compra;1;100", "31/02/2024;compra;1;100", "10/01/2024;regalo;1;100", "10/01/2024;compra;1.234;100", "10/01/2024;compra;0;100", "10/01/2024;compra;1;gratis", "10/01/2024;compra;1;100;x", "10/01/2024,compra,1,100"].join("\n");
    expect(parsePastedTrades(text, "es").problems).toEqual([
      { line: 2, problem: "date" },
      { line: 3, problem: "side" },
      { line: 4, problem: "ambiguous" },
      { line: 5, problem: "units" },
      { line: 6, problem: "amount" },
      { line: 7, problem: "fee" },
      { line: 8, problem: "columns" },
    ]);
  });
});
