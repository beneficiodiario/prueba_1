import { describe, expect, it } from "vitest";
import { INTEREST_LINKS } from "./catalog";
import {
  PROTECTION_CENTS,
  SlotConflictError,
  applyPurchase,
  checkPurchase,
  currentSlot,
  minBid,
  monthStart,
  normalizeLinkUrl,
  protectionEnd,
  seasonEnd,
  type SlotState,
} from "./slot";

const now = Date.UTC(2026, 5, 10, 12);
const empty = currentSlot(null, now);
const bid = (slot: SlotState, userId: string, amountCents: number, at = now) =>
  applyPurchase(slot, { kind: "take", userId, amountCents, title: userId, url: `https://${userId}.com/` }, at);
const protect = (slot: SlotState, userId: string, at = now) => applyPurchase(slot, { kind: "protect", userId, amountCents: PROTECTION_CENTS }, at);

describe("pujas", () => {
  it("cuesta 1 € libre y, ocupado, 1 € más que la última puja aunque fuera alta", () => {
    expect(minBid(empty)).toBe(100);
    const a = bid(empty, "ana", 100);
    expect(minBid(a)).toBe(200);
    const b = bid(a, "bea", 1000);
    expect(b.holder?.userId).toBe("bea");
    expect(b.takeovers).toBe(1);
    expect(minBid(b)).toBe(1100);
  });

  it("rechaza una puja que ya no llega", () => {
    expect(() => bid(bid(empty, "ana", 500), "bea", 500)).toThrow(SlotConflictError);
  });

  it("recuerda a quién se lo han quitado, y subir la puja propia no cuenta como quitárselo", () => {
    const b = bid(bid(empty, "ana", 100), "bea", 200);
    expect(b.previous?.userId).toBe("ana");
    const raised = bid(b, "bea", 300);
    expect(raised.previous?.userId).toBe("ana");
    expect(raised.takeovers).toBe(1);
  });

  it("solo acepta enlaces https con dominio", () => {
    expect(normalizeLinkUrl("https://ejemplo.com/x")).toBe("https://ejemplo.com/x");
    for (const bad of ["http://ejemplo.com", "javascript:alert(1)", "https://user:pw@ejemplo.com", "https://192.168.1.1"]) {
      expect(normalizeLinkUrl(bad), bad).toBeNull();
    }
  });
});

describe("protección de un mes natural completo", () => {
  it("bloquea a los demás hasta el último día del mes siguiente", () => {
    const a = bid(empty, "ana", 100);
    expect(checkPurchase(a, "protect", "bea", now).ok).toBe(false);
    const p = protect(a, "ana");
    // Comprada el 10 de junio: lo que queda de junio y todo julio (en Madrid, UTC+2).
    expect(p.protectedUntil).toBe(Date.UTC(2026, 6, 31, 22));
    expect(checkPurchase(p, "take", "bea", p.protectedUntil! - 1).ok).toBe(false);
    expect(checkPurchase(p, "take", "bea", p.protectedUntil!).ok).toBe(true);
    // Quien la quita empieza sin protección.
    expect(bid(p, "bea", 200, p.protectedUntil!).protectedUntil).toBeNull();
  });

  it("comprada el día 1 cubre justo ese mes, también con el cambio de hora por medio", () => {
    const first = monthStart(2026, 3) + 1;
    expect(first - 1).toBe(Date.UTC(2026, 1, 28, 23));
    expect(protectionEnd(bid(empty, "ana", 100, first), first)).toBe(Date.UTC(2026, 2, 31, 22));
  });

  it("otra compra añade el mes siguiente", () => {
    const twice = protect(protect(bid(empty, "ana", 100), "ana"), "ana");
    expect(twice.protectedUntil).toBe(monthStart(2026, 9));
  });

  it("no se vende si el mes completo no cabe antes del 31 de diciembre", () => {
    const november = Date.UTC(2026, 10, 20, 12);
    const a = bid(empty, "ana", 100);
    expect(protect(a, "ana", november).protectedUntil).toBe(seasonEnd(2026));
    expect(checkPurchase(protect(a, "ana", november), "protect", "ana", november).ok).toBe(false);
    expect(protectionEnd(a, monthStart(2026, 12) + 1)).toBe(seasonEnd(2026));
    expect(checkPurchase(a, "protect", "ana", Date.UTC(2026, 11, 2, 12)).ok).toBe(false);
  });
});

describe("reinicio anual", () => {
  it("vale hasta que acaban las 23:59 del 31 de diciembre en Madrid y luego queda libre a 1 €", () => {
    const a = bid(empty, "ana", 900);
    const lastSecond = Date.UTC(2026, 11, 31, 22, 59, 59);
    expect(currentSlot(a, lastSecond).holder?.userId).toBe("ana");
    const reset = currentSlot(a, lastSecond + 1000);
    expect(reset).toMatchObject({ season: 2027, holder: null, previous: null, protectedUntil: null });
    expect(minBid(reset)).toBe(100);
  });

  it("los links de BeneficioDiario son fijos y cada uno dice para qué sirve en los dos idiomas", () => {
    expect(INTEREST_LINKS.length).toBeGreaterThan(0);
    const hooks = INTEREST_LINKS.flatMap((l) => [l.hook, l.en.hook]);
    expect(new Set(hooks).size).toBe(hooks.length);
  });
});
