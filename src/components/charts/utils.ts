/** Helpers geométricos compartidos por los gráficos SVG. Módulo puro: se puede importar desde el servidor. */

export interface Point {
  x: number;
  y: number;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Escala lineal: devuelve una función que proyecta `domain` sobre `range`. */
export function linearScale(
  [d0, d1]: readonly [number, number],
  [r0, r1]: readonly [number, number],
): (v: number) => number {
  const span = d1 - d0;
  if (span === 0) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

const sign = (n: number) => (n < 0 ? -1 : 1);

/** Pendiente en el punto central (Steffen, como d3.curveMonotoneX). */
function interiorSlope(p0: Point, p1: Point, p2: Point): number {
  const h0 = p1.x - p0.x;
  const h1 = p2.x - p1.x;
  const s0 = (p1.y - p0.y) / h0;
  const s1 = (p2.y - p1.y) / h1;
  const p = (s0 * h1 + s1 * h0) / (h0 + h1);
  return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
}

/** Pendiente en un extremo a partir de la tangente vecina. */
function edgeSlope(p0: Point, p1: Point, t: number): number {
  const h = p1.x - p0.x;
  return h ? ((3 * (p1.y - p0.y)) / h - t) / 2 : t;
}

/**
 * Curva cúbica monótona (sin sobreoscilaciones) que pasa por todos los puntos.
 * Los puntos deben venir ordenados por `x`.
 */
export function monotonePath(points: readonly Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  const f = (v: number) => Math.round(v * 100) / 100;
  if (n === 1) return `M${f(points[0].x)},${f(points[0].y)}`;
  if (n === 2) return `M${f(points[0].x)},${f(points[0].y)}L${f(points[1].x)},${f(points[1].y)}`;

  const tangents: number[] = new Array(n);
  for (let i = 1; i < n - 1; i++) tangents[i] = interiorSlope(points[i - 1], points[i], points[i + 1]);
  tangents[0] = edgeSlope(points[0], points[1], tangents[1]);
  tangents[n - 1] = edgeSlope(points[n - 1], points[n - 2], tangents[n - 2]);

  let d = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = (b.x - a.x) / 3;
    d += `C${f(a.x + dx)},${f(a.y + dx * tangents[i])},${f(b.x - dx)},${f(b.y - dx * tangents[i + 1])},${f(b.x)},${f(b.y)}`;
  }
  return d;
}

/** Área cerrada bajo (o sobre) la curva monótona hasta `baselineY`. */
export function areaPath(points: readonly Point[], baselineY: number): string {
  if (points.length < 2) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${monotonePath(points)}L${last.x},${baselineY}L${first.x},${baselineY}Z`;
}

function niceNumber(range: number, round: boolean): number {
  const exponent = Math.floor(Math.log10(range));
  const fraction = range / 10 ** exponent;
  let nice: number;
  if (round) nice = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
  else nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * 10 ** exponent;
}

export interface NiceScale {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

/** Dominio "redondo" con ~`ticks` marcas. Tolera min === max y valores no finitos. */
export function niceScale(min: number, max: number, ticks = 4): NiceScale {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 0;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    // Valores idénticos: la línea queda centrada en un dominio que incluye el 0.
    const v = lo;
    if (v === 0) hi = 1;
    else if (v > 0) [lo, hi] = [0, v * 2];
    else [lo, hi] = [v * 2, 0];
  }
  // Rangos que desbordan (p. ej. ±1e308) se acotan para que el paso sea finito.
  const range = Math.min(hi - lo, Number.MAX_VALUE);
  const step = niceNumber(niceNumber(range, false) / Math.max(1, ticks), true);
  const niceMin = Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;
  // Se itera por índice: con magnitudes enormes frente al paso, `v += step` no avanza
  // (1e17 + 5 === 1e17) y el bucle no terminaba nunca.
  const count = Math.min(MAX_TICKS, Math.max(0, Math.round((niceMax - niceMin) / step)));
  const out: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = Math.round((niceMin + i * step) / step) * step;
    if (out.length === 0 || t !== out[out.length - 1]) out.push(t);
  }
  return { min: niceMin, max: niceMax, step, ticks: out };
}

const MAX_TICKS = 50;

/** Descarta valores no finitos (NaN, ±Infinity) que romperían los trazados SVG. */
export function finiteOr(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

/** Índices de etiquetas a mostrar para que quepan en `maxLabels`. */
export function labelIndices(count: number, maxLabels: number): number[] {
  if (count <= 0) return [];
  if (count <= maxLabels) return Array.from({ length: count }, (_, i) => i);
  const step = (count - 1) / (Math.max(2, maxLabels) - 1);
  const set = new Set<number>();
  for (let i = 0; i < maxLabels; i++) set.add(Math.round(i * step));
  return [...set];
}

/** Arco SVG (sentido horario, ángulos en radianes con 0 = arriba). */
export function arcPath(cx: number, cy: number, r: number, start: number, end: number): string {
  // Redondeo a 3 decimales: Math.sin/cos de Node y del navegador difieren en el último bit y el SSR no hidrataba igual.
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const pt = (a: number) => `${round(cx + r * Math.sin(a))},${round(cy - r * Math.cos(a))}`;
  const span = end - start;
  if (span >= Math.PI * 2 - 1e-6) {
    const mid = start + Math.PI;
    return `M${pt(start)}A${r},${r} 0 1 1 ${pt(mid)}A${r},${r} 0 1 1 ${pt(start)}`;
  }
  const large = span > Math.PI ? 1 : 0;
  return `M${pt(start)}A${r},${r} 0 ${large} 1 ${pt(end)}`;
}

/** Id seguro para `url(#id)` a partir de `useId()`. */
export function svgId(raw: string, prefix: string): string {
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}
