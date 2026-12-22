import { describe, expect, it, vi } from "vitest";
import { FRAMES, MILESTONES, findFrame } from "./catalog";
import type { MilestoneProgress } from "./types";
import {
  applyReferralBestEffort,
  displayNameError,
  formatMonthDay,
  formatYearMonth,
  frameHowTo,
  frameStatusLabel,
  handleError,
  initialsOf,
  inviteUrl,
  invitedLabel,
  normalizeHandleInput,
  normalizeInviteKey,
  pendingLabel,
  profileFormChanges,
  parseReferralParam,
  photoFileError,
  profileUrl,
  registerWithRef,
  reportMailto,
  squareCrop,
  withReferral,
} from "./ui-logic";

describe("dirección pública", () => {
  it("normaliza lo que se escribe", () => {
    expect(normalizeHandleInput("  @Ana.Prueba ")).toBe("ana.prueba");
  });

  it.each([
    ["", null],
    ["ana", null],
    ["ana_prueba-2026", null],
    ["a.b", null],
    ["ab", "Mínimo 3 caracteres."],
    ["a".repeat(21), "Máximo 20 caracteres."],
    ["ana prueba", expect.stringContaining("Sin espacios")],
    ["añil", expect.stringContaining("sin tilde")],
    ["-ana", "Tiene que empezar y terminar por una letra o un número."],
    ["ana.", "Tiene que empezar y terminar por una letra o un número."],
    ["admin", "Esa dirección está reservada. Prueba con otra."],
    ["a.d.m.i.n", "Esa dirección está reservada. Prueba con otra."],
    ["beneficio.diario", "Esa dirección está reservada. Prueba con otra."],
    ["soy-control_diario", "Esa dirección está reservada. Prueba con otra."],
    ["diario.de.ana", null],
  ])("%s → %s", (value, expected) => {
    expect(handleError(value)).toEqual(expected);
  });
});

describe("guardar el formulario del perfil", () => {
  it("solo envía el nombre si la persona lo ha cambiado", () => {
    expect(profileFormChanges("Ana Pérez", "Ana Pérez", "ana", "ana")).toEqual({});
    expect(profileFormChanges("  Ana Pérez ", "Ana Pérez", "nueva", "ana")).toEqual({ handle: "nueva" });
    expect(profileFormChanges("Ana", "Ana Pérez", "ana", "ana")).toEqual({ displayName: "Ana" });
    expect(profileFormChanges("Ana Pérez", "Ana Pérez", "", "ana")).toEqual({ handle: null });
    expect(profileFormChanges("Ana Pérez", "Ana Pérez", "ana", null)).toEqual({ handle: "ana" });
  });
});

describe("nombre e iniciales", () => {
  it("exige nombre y respeta el máximo", () => {
    expect(displayNameError("  ")).toMatch(/Escribe/);
    expect(displayNameError("x".repeat(41))).toMatch(/Máximo 40/);
    expect(displayNameError("Ana")).toBeNull();
  });

  it("saca iniciales de nombre y apellido", () => {
    expect(initialsOf("ana maría prueba")).toBe("AP");
    expect(initialsOf("Óscar")).toBe("Ó");
    expect(initialsOf("")).toBe("?");
  });
});

describe("foto", () => {
  it("recorta en cuadrado centrado sin ampliar", () => {
    expect(squareCrop(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000, target: 512 });
    expect(squareCrop(300, 600)).toEqual({ sx: 0, sy: 150, side: 300, target: 300 });
  });

  it("rechaza lo que no es imagen o es enorme", () => {
    expect(photoFileError({ type: "application/pdf", size: 10 })).toMatch(/no es una imagen/);
    expect(photoFileError({ type: "image/jpeg", size: 30 * 1024 * 1024 })).toMatch(/demasiado grande/);
    expect(photoFileError({ type: "image/jpeg", size: 0 })).toMatch(/vacío/);
    expect(photoFileError({ type: "image/heic", size: 2_000_000 })).toBeNull();
  });
});

describe("fechas", () => {
  it("formatea en español", () => {
    expect(formatMonthDay("12-01")).toBe("1 de diciembre");
    expect(formatMonthDay("01-06")).toBe("6 de enero");
    expect(formatYearMonth("2026-12")).toBe("diciembre de 2026");
    expect(formatYearMonth("raro")).toBe("raro");
  });
});

describe("marcos", () => {
  const progress: MilestoneProgress[] = MILESTONES.map((m) => ({ ...m, current: 3, done: false }));

  it("explica cómo se consigue cada marco", () => {
    for (const frame of FRAMES) {
      for (const state of ["disponible", "reclamable", "bloqueado", "proximamente"] as const) {
        expect(frameHowTo(frame, state, progress).length).toBeGreaterThan(10);
      }
    }
    expect(frameHowTo(findFrame("cazatickets")!, "bloqueado", progress)).toBe("Guarda 10 tickets escaneados. Llevas 3 de 10.");
    expect(frameHowTo(findFrame("navidad")!, "bloqueado")).toContain("del 1 de diciembre al 6 de enero");
    expect(frameHowTo(findFrame("navidad")!, "reclamable")).toContain("antes del 6 de enero");
    for (const id of ["oro", "cazatickets", "navidad", "regalo"] as const) {
      expect(frameHowTo(findFrame(id)!, "proximamente", progress)).toContain("Próximamente");
      expect(frameHowTo(findFrame(id)!, "proximamente", progress, "en")).toContain("Coming soon");
    }
    expect(frameHowTo(findFrame("cazatickets")!, "proximamente", progress)).not.toContain("Llevas");
  });

  it("etiqueta el estado", () => {
    expect(frameStatusLabel("disponible", true)).toBe("En uso");
    expect(frameStatusLabel("reclamable", false)).toBe("¡Consíguelo ya!");
    expect(frameStatusLabel("proximamente", false)).toBe("Próximamente");
    expect(frameStatusLabel("bloqueado", false)).toBe("Bloqueado");
  });
});

describe("enlaces y referidos", () => {
  it("construye los enlaces", () => {
    expect(inviteUrl("https://x.test", "abcdefgh")).toBe("https://x.test/r/abcdefgh");
    expect(profileUrl("https://x.test", "ana.p")).toBe("https://x.test/u/ana.p");
    expect(registerWithRef("abcdefgh")).toBe("/registro?ref=abcdefgh");
    expect(withReferral("/login?next=%2Fapp%2Fperfil", "abcdefgh")).toBe("/login?next=%2Fapp%2Fperfil&ref=abcdefgh");
    expect(withReferral("/login", null)).toBe("/login");
    // El ancla va siempre al final.
    expect(withReferral("/#como-funciona", "abcdefgh")).toBe("/?ref=abcdefgh#como-funciona");
    expect(withReferral("/#", "abcdefgh")).toBe("/?ref=abcdefgh#");
  });

  it("entiende el enlace, la @dirección o el código de quien invita", () => {
    for (const written of ["ana.p", " @Ana.P ", "https://app.example.test/u/ana.p", "app.example.test/r/ana.p/?utm_source=x#y"]) {
      expect(normalizeInviteKey(written), written).toBe("ana.p");
    }
    expect(normalizeInviteKey("ABCDEFGH")).toBe("abcdefgh");
    for (const wrong of ["", "  ", "ana p", "https://app.example.test/", "https://app.example.test/r/", "a".repeat(301), 7, null, undefined, {}]) {
      expect(normalizeInviteKey(wrong), String(wrong)).toBeNull();
    }
  });

  it("dice cuántas personas se han registrado sin empezar", () => {
    expect(pendingLabel(1)).toMatch(/^1 persona se ha registrado/);
    expect(pendingLabel(3)).toMatch(/^3 personas se han registrado/);
    expect(pendingLabel(3, "en")).toMatch(/^3 people/);
  });

  it("solo acepta códigos con formato", () => {
    expect(parseReferralParam(" ABCDEFGH ")).toBe("abcdefgh");
    expect(parseReferralParam(["abcdefgh", "zzzzzzzz"])).toBe("abcdefgh");
    expect(parseReferralParam("abcdefg1")).toBeNull(); // el 1 no está en el alfabeto
    expect(parseReferralParam("abc")).toBeNull();
    expect(parseReferralParam(undefined)).toBeNull();
  });

  it("cuenta invitaciones sin nombres", () => {
    expect(invitedLabel(0)).toMatch(/Aún no/);
    expect(invitedLabel(1)).toBe("1 persona invitada por ti ya usa Velora.");
    expect(invitedLabel(4)).toBe("4 personas invitadas por ti ya usan Velora.");
  });

  it("el enlace de denuncia va al correo de contacto con el perfil", () => {
    const href = reportMailto("contacto@x.test", "ana", "https://x.test");
    expect(href.startsWith("mailto:contacto@x.test?subject=")).toBe(true);
    expect(decodeURIComponent(href)).toContain("https://x.test/u/ana");
  });
});

describe("applyReferralBestEffort", () => {
  it("no hace nada sin código", async () => {
    const apply = vi.fn();
    await applyReferralBestEffort(null, apply);
    expect(apply).not.toHaveBeenCalled();
  });

  it("aplica el código", async () => {
    const apply = vi.fn().mockResolvedValue({ ok: true });
    await applyReferralBestEffort("abcdefgh", apply);
    expect(apply).toHaveBeenCalledWith("abcdefgh");
  });

  it("nunca lanza aunque falle", async () => {
    await expect(applyReferralBestEffort("abcdefgh", () => Promise.reject(new Error("x")))).resolves.toBeUndefined();
    await expect(
      applyReferralBestEffort("abcdefgh", () => {
        throw new Error("síncrono");
      }),
    ).resolves.toBeUndefined();
  });

  it("no espera más del límite", async () => {
    vi.useFakeTimers();
    try {
      const pending = applyReferralBestEffort("abcdefgh", () => new Promise(() => {}), 1500);
      await vi.advanceTimersByTimeAsync(1500);
      await expect(pending).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
