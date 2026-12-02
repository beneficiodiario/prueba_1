import { describe, expect, it } from "vitest";
import { announcementText, toastDuration } from "./toast";

describe("announcementText", () => {
  it("une mensaje y descripción", () => {
    expect(announcementText({ id: 1, message: "Gasto guardado", description: "Supermercado" })).toBe(
      "Gasto guardado. Supermercado",
    );
  });

  it("dos avisos idénticos seguidos producen textos distintos (para que se vuelvan a anunciar)", () => {
    const a = announcementText({ id: 7, message: "Sin conexión" });
    const b = announcementText({ id: 8, message: "Sin conexión" });
    expect(a).not.toBe(b);
    expect(a.trim()).toBe(b.trim());
  });
});

describe("toastDuration", () => {
  it("4 s por defecto, 8 s si hay acción y respeta la duración explícita", () => {
    expect(toastDuration({})).toBe(4000);
    expect(toastDuration({ action: { label: "Deshacer", onClick: () => {} } })).toBe(8000);
    expect(toastDuration({ duration: 2000, action: { label: "Deshacer", onClick: () => {} } })).toBe(2000);
  });
});
