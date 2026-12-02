import { describe, expect, it } from "vitest";
import {
  CONSENT_STORAGE_KEY,
  clearConsent,
  createConsent,
  parseConsent,
  readConsent,
  serializeConsent,
  writeConsent,
  type ConsentStorage,
} from "./consent-store";

function memoryStorage(): ConsentStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const throwing: ConsentStorage = {
  getItem: () => {
    throw new Error("bloqueado");
  },
  setItem: () => {
    throw new Error("bloqueado");
  },
  removeItem: () => {
    throw new Error("bloqueado");
  },
};

describe("consent-store", () => {
  it("crea un estado con necesarias siempre activas y fecha ISO", () => {
    const state = createConsent(true, new Date("2026-12-02T10:00:00Z"));
    expect(state).toEqual({ necessary: true, analytics: true, decidedAt: "2026-12-02T10:00:00.000Z" });
  });

  it("serializa y vuelve a leer exactamente la misma forma", () => {
    const state = createConsent(false, new Date("2026-12-02T10:00:00Z"));
    const raw = serializeConsent(state);
    expect(JSON.parse(raw)).toEqual({ necessary: true, analytics: false, decidedAt: "2026-12-02T10:00:00.000Z" });
    expect(parseConsent(raw)).toEqual(state);
  });

  it.each([
    [null],
    [""],
    ["no es json"],
    ["null"],
    ["[]"],
    [JSON.stringify({ necessary: false, analytics: false, decidedAt: "2026-12-02T10:00:00Z" })],
    [JSON.stringify({ necessary: true, analytics: "sí", decidedAt: "2026-12-02T10:00:00Z" })],
    [JSON.stringify({ necessary: true, analytics: true })],
    [JSON.stringify({ necessary: true, analytics: true, decidedAt: "ayer" })],
  ])("trata %s como sin decidir", (raw) => {
    expect(parseConsent(raw)).toBeNull();
  });

  it("ignora campos extra al leer", () => {
    const raw = JSON.stringify({ necessary: true, analytics: true, decidedAt: "2026-12-02T10:00:00Z", extra: 1 });
    expect(parseConsent(raw)).toEqual({ necessary: true, analytics: true, decidedAt: "2026-12-02T10:00:00Z" });
  });

  it("escribe, lee y borra en el almacenamiento con la clave esperada", () => {
    const storage = memoryStorage();
    expect(readConsent(storage)).toBeNull();
    const state = createConsent(true);
    expect(writeConsent(storage, state)).toBe(true);
    expect(storage.data.has(CONSENT_STORAGE_KEY)).toBe(true);
    expect(readConsent(storage)).toEqual(state);
    clearConsent(storage);
    expect(readConsent(storage)).toBeNull();
  });

  it("no falla si el almacenamiento no está disponible", () => {
    const state = createConsent(false);
    expect(readConsent(null)).toBeNull();
    expect(writeConsent(null, state)).toBe(false);
    expect(readConsent(throwing)).toBeNull();
    expect(writeConsent(throwing, state)).toBe(false);
    expect(() => clearConsent(throwing)).not.toThrow();
  });
});
