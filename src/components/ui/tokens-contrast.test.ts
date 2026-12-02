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

const themes = { claro: light, oscuro: dark } as const;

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

  it("botón destructivo: blanco sobre --danger-solid ≥ 4,5:1", () => {
    expect(ratio(WHITE, c("danger-solid"))).toBeGreaterThanOrEqual(4.5);
  });

  it("anillo de foco (brand-fg) ≥ 3:1 frente a bg y surface", () => {
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--brand-fg\)/);
    expect(ratio(c("brand-fg"), c("bg"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("brand-fg"), c("surface"))).toBeGreaterThanOrEqual(3);
  });

  it("controles: borde/pista en fg-subtle y relleno brand-600 ≥ 3:1 frente a la superficie", () => {
    expect(ratio(c("fg-subtle"), c("surface"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("brand-600"), c("surface"))).toBeGreaterThanOrEqual(3);
    // Marca blanca de la casilla / pulgar del interruptor sobre su relleno.
    expect(ratio(WHITE, c("brand-600"))).toBeGreaterThanOrEqual(3);
    expect(ratio(WHITE, c("fg-subtle"))).toBeGreaterThanOrEqual(3);
  });
});
