import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Bloquea el contraste WCAG 2.2 AA de los tokens de `globals.css` en ambos temas.
 * Texto normal ≥ 4,5:1; componentes de interfaz y texto grande ≥ 3:1.
 */
const css = readFileSync(path.resolve(import.meta.dirname, "../../app/globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`No encuentro ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2].toLowerCase();
  return out;
}

const light = block(":root");
const dark = { ...light, ...block(".dark") };
const highLight = block('\n[data-contrast="high"]');
const highDark = block('.dark[data-contrast="high"]');

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const ratio = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Color con opacidad `alpha` pintado sobre `bg` (como `bg-success/12` sobre la superficie). */
const over = (fg: RGB, alpha: number, bg: RGB): RGB => fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha))) as RGB;
const WHITE: RGB = [255, 255, 255];

const highThemes = {
  "claro, alto contraste": { ...light, ...highLight },
  "oscuro, alto contraste": { ...dark, ...highDark },
} as const;
const themes = { claro: light, oscuro: dark, ...highThemes } as const;

describe.each(Object.entries(themes))("tema %s", (_, t) => {
  const c = (name: string) => {
    const v = t[name];
    if (!v) throw new Error(`Falta el token --${name}`);
    return rgb(v);
  };

  it.each([
    ["fg-muted", "bg"],
    ["fg-muted", "surface"],
    ["fg-muted", "surface-sunken"],
    ["fg-subtle", "bg"],
    ["fg-subtle", "surface"],
    ["fg-subtle", "surface-sunken"],
    ["brand-fg", "bg"],
    ["brand-fg", "surface"],
    ["brand-fg", "surface-sunken"],
    ["success-fg", "surface"],
    ["success-fg", "surface-sunken"],
    ["danger-fg", "surface"],
    ["danger-fg", "surface-sunken"],
    ["warning-fg", "surface"],
    ["warning-fg", "surface-sunken"],
    ["info-fg", "surface"],
  ])("texto %s sobre %s ≥ 4,5:1", (fg, bg) => {
    expect(ratio(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
  });

  const BOTH = ["surface", "surface-sunken"] as const;
  it.each([
    ["success-fg", "success", 0.12, BOTH],
    ["danger-fg", "danger", 0.12, BOTH],
    ["warning-fg", "warning", 0.14, BOTH],
    ["info-fg", "info", 0.12, BOTH],
    ["brand-fg", "brand-500", 0.12, BOTH],
    // Hover de Button "soft" (sobre tarjetas).
    ["brand-fg", "brand-500", 0.2, ["surface"] as const],
  ] as const)("píldora: %s sobre %s/%s ≥ 4,5:1", (fg, tint, alpha, bases) => {
    for (const base of bases) {
      expect(ratio(c(fg), over(c(tint), alpha, c(base)))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("texto blanco sobre las paradas del degradado de marca ≥ 4,5:1", () => {
    const m = css.match(/@utility bg-brand-gradient\s*\{[^}]*?linear-gradient\(([^;]*)\);/);
    expect(m).not.toBeNull();
    const stops = [...(m?.[1] ?? "").matchAll(/var\(--([\w-]+)\)/g)].map((s) => s[1]);
    expect(stops.length).toBeGreaterThanOrEqual(2);
    for (const s of stops) expect(ratio(WHITE, c(s))).toBeGreaterThanOrEqual(4.5);
  });

  // El verde claro de los ingresos se queda a propósito en 3:1: quien necesita más tiene el alto contraste.
  it("importes: gastos ≥ 4,5:1 e ingresos ≥ 3:1", () => {
    for (const base of BOTH) {
      expect(ratio(c("expense"), c(base))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("income"), c(base))).toBeGreaterThanOrEqual(3);
    }
  });

  it("botón destructivo: blanco sobre --danger-solid ≥ 4,5:1", () => {
    expect(ratio(WHITE, c("danger-solid"))).toBeGreaterThanOrEqual(4.5);
  });

  it("anillo de foco (brand-fg) ≥ 3:1 frente a bg y surface", () => {
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--brand-fg\)/);
    expect(ratio(c("brand-fg"), c("bg"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("brand-fg"), c("surface"))).toBeGreaterThanOrEqual(3);
  });

  it("controles: borde en fg-subtle, pista en track-off y relleno brand-600 ≥ 3:1 frente a la superficie", () => {
    expect(ratio(c("fg-subtle"), c("surface"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("track-off"), c("surface"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("brand-600"), c("surface"))).toBeGreaterThanOrEqual(3);
    // Marca blanca de la casilla / pulgar del interruptor sobre su relleno.
    expect(ratio(WHITE, c("brand-600"))).toBeGreaterThanOrEqual(3);
    expect(ratio(WHITE, c("track-off"))).toBeGreaterThanOrEqual(3);
  });
});

/** Cómo ve un color cada daltonismo completo: matrices de Machado, Oliveira y Fernandes (2009), sobre RGB lineal. */
const COLOUR_BLINDNESS = {
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
} as const;

/** Distancia en OKLab (×100) entre dos colores vistos con ese daltonismo. */
function distance(a: RGB, b: RGB, matrix: readonly (readonly number[])[]): number {
  const oklab = (color: RGB) => {
    const linear = color.map(channel);
    const [r, g, bl] = matrix.map((row) => Math.min(1, Math.max(0, row.reduce((sum, k, i) => sum + k * linear[i], 0))));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]));
}

describe("alto contraste", () => {
  it("el bloque oscuro redefine todo lo que cambia el claro", () => {
    expect(Object.keys(highDark).sort()).toEqual(Object.keys(highLight).sort());
  });

  describe.each(Object.entries(highThemes))("tema %s", (_, t) => {
    it.each(["fg", "fg-muted", "fg-subtle", "brand-fg", "success-fg", "danger-fg", "warning-fg", "info-fg", "income", "expense"] as const)(
      "texto %s ≥ 7:1",
      (name) => {
        for (const base of ["surface", "surface-sunken"] as const) expect(ratio(rgb(t[name]), rgb(t[base]))).toBeGreaterThanOrEqual(7);
      },
    );

    it("bordes ≥ 3:1", () => {
      expect(ratio(rgb(t.line), rgb(t.surface))).toBeGreaterThanOrEqual(3);
    });

    it.each(Object.entries(COLOUR_BLINDNESS))("ingresos y gastos se distinguen con %s", (_name, matrix) => {
      expect(distance(rgb(t.income), rgb(t.expense), matrix)).toBeGreaterThanOrEqual(20);
      expect(distance(rgb(t["success-fg"]), rgb(t["danger-fg"]), matrix)).toBeGreaterThanOrEqual(20);
    });
  });
});
