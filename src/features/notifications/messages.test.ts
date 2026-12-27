import { describe, expect, it } from "vitest";
import { budgetsMessage, chargesMessage, joinedMessage, movementMessage, reminderMessage, splitClaimMessage, summaryMessage, testMessage } from "./messages";

const TODAY = "2026-12-22";
const TOMORROW = "2026-12-23";
const charge = (name: string, date = TOMORROW) => ({ name, date });
const casa = { name: "Casa", url: "/app/cuentas/1" };

describe("textos de los avisos", () => {
  it("cargos: uno, varios, de hoy y mezclados", () => {
    expect(chargesMessage([charge("Alquiler")], TODAY, "es").title).toBe("Mañana se cobra Alquiler");
    expect(chargesMessage([charge("Alquiler", TODAY)], TODAY, "es").title).toBe("Hoy se cobra Alquiler");
    expect(chargesMessage([charge("Alquiler"), charge("Luz"), charge("Gas")], TODAY, "es")).toMatchObject({
      title: "Mañana se cobran 3 cargos",
      body: "Alquiler, Luz y Gas",
      url: "/app/recurrentes",
    });
    expect(chargesMessage([charge("Alquiler", TODAY), charge("Luz")], TODAY, "es").title).toBe("2 cargos entre hoy y mañana");
    expect(chargesMessage([charge("Rent"), charge("Power")], TODAY, "en")).toMatchObject({ title: "2 payments are charged tomorrow", body: "Rent and Power" });
  });

  it("presupuestos: superado, cerca y los dos a la vez", () => {
    expect(budgetsMessage(["Ocio"], [], "es").title).toBe("Te has pasado del presupuesto en Ocio");
    expect(budgetsMessage([], ["Ocio"], "es").title).toBe("Te queda poco presupuesto en Ocio");
    expect(budgetsMessage(["Ocio"], ["Casa", "Ropa"], "es")).toMatchObject({
      title: "Revisa tus presupuestos",
      body: "Te has pasado en Ocio. Te queda poco en Casa y Ropa.",
    });
  });

  it("resumen, recordatorio y cuentas compartidas", () => {
    expect(summaryMessage("2026-11", 1, "es")).toMatchObject({ title: "Tu resumen de noviembre está listo", url: "/app/movimientos?mes=2026-11" });
    expect(summaryMessage("2026-11", 42, "en").body).toContain("42 transactions");
    expect(reminderMessage("2026-12-10", "es").body).toContain("10 de diciembre");
    expect(joinedMessage("Luis", casa, "es").title).toBe("Luis se ha unido a «Casa»");
    expect(movementMessage("Ana", { kind: "income", merchant: null }, casa, "es")).toMatchObject({ title: "Ana ha apuntado un ingreso", body: "En «Casa»." });
    expect(movementMessage("Ana", { kind: "expense", merchant: "Mercado" }, casa, "en")).toMatchObject({ title: "Ana added an expense", body: "Mercado, in “Casa”.", url: casa.url });
    expect(splitClaimMessage("Ana", "Cena", "split:1:a", "es")).toEqual({
      title: "Ana dice que ya ha pagado",
      body: "Su parte de «Cena». Confírmalo cuando te llegue.",
      url: "/app/dividir",
      tag: "split:1:a",
    });
    expect(testMessage("en").title).toBe("Notifications are working");
  });
});
