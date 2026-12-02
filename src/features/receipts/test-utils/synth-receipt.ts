import sharp from "sharp";

/**
 * Generador de "fotos" sintéticas de tickets para los tests de OCR (solo tests).
 * Dibuja el ticket como SVG con fuente monoespaciada y le aplica las degradaciones
 * típicas de una foto de móvil.
 */

export interface Degrade {
  blur?: number;
  noise?: number;
  rotate?: number;
  shadow?: boolean;
  ink?: string;
  jpeg?: number;
  fontSize?: number;
  /** Papel sobre una mesa oscura (márgenes amplios alrededor). */
  table?: boolean;
  /** Divide la resolución final (foto lejana / móvil modesto). */
  downscale?: number;
  /** Oscurece toda la foto (poca luz). */
  dim?: number;
  /** Semilla del ruido (reproducible). */
  seed?: number;
}

/** PRNG determinista (mulberry32): el mismo caso produce siempre la misma foto. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Capa de ruido gaussiano (media 225, desviación `sigma`) con semilla. */
async function noiseLayer(width: number, height: number, sigma: number, seed: number): Promise<Buffer> {
  const rand = rng(seed);
  const px = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const u = Math.max(rand(), 1e-9);
    const v = rand();
    const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    const val = Math.max(0, Math.min(255, Math.round(225 + g * sigma)));
    px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = val;
  }
  return sharp(px, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const PAPER = "#f6f4ee";

async function degrade(svg: string, width: number, height: number, d: Degrade): Promise<Buffer> {
  let buf = await sharp(Buffer.from(svg)).flatten({ background: PAPER }).png().toBuffer();
  if (d.shadow) {
    // Sombra de la mano/móvil: degradado diagonal que oscurece una esquina.
    const shadow = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="0.55" stop-color="#d8d8d8"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
    buf = await sharp(buf).composite([{ input: Buffer.from(shadow), blend: "multiply" }]).png().toBuffer();
  }
  if (d.noise) {
    const noise = await noiseLayer(width, height, d.noise, d.seed ?? 1);
    buf = await sharp(buf).composite([{ input: noise, blend: "multiply" }]).png().toBuffer();
  }
  const tableColor = "#3b3530";
  let img = sharp(buf);
  if (d.blur) img = img.blur(d.blur);
  if (d.rotate) img = img.rotate(d.rotate, { background: d.table ? tableColor : "#e8e6e0" });
  buf = await img.png().toBuffer();
  if (d.table) {
    const m = await sharp(buf).metadata();
    buf = await sharp({ create: { width: (m.width ?? 0) + 200, height: (m.height ?? 0) + 240, channels: 3, background: tableColor } })
      .composite([{ input: buf, left: 100, top: 120 }])
      .png()
      .toBuffer();
  }
  if (d.dim) buf = await sharp(buf).modulate({ brightness: d.dim }).png().toBuffer();
  if (d.downscale) {
    const m = await sharp(buf).metadata();
    buf = await sharp(buf).resize(Math.round((m.width ?? 0) / d.downscale)).png().toBuffer();
  }
  return d.jpeg ? sharp(buf).jpeg({ quality: d.jpeg }).toBuffer() : buf;
}

/** Ticket con todas las líneas del mismo tamaño. */
export async function renderReceipt(lines: string[], d: Degrade = {}): Promise<Buffer> {
  const fs = d.fontSize ?? 26;
  const lh = Math.round(fs * 1.45);
  const width = Math.round(fs * 0.6 * 34 + 80);
  const height = lines.length * lh + 120;
  const text = lines.map((l, i) => `<text x="40" y="${70 + i * lh}" xml:space="preserve">${esc(l)}</text>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${PAPER}"/><g font-family="Courier New, DejaVu Sans Mono, Liberation Mono, monospace" font-size="${fs}" fill="${d.ink ?? "#111"}" font-weight="bold">${text}</g></svg>`;
  return degrade(svg, width, height, d);
}

/**
 * Línea de un ticket con tamaños mezclados (como los reales: comercio y total grandes,
 * cabecera con dirección/NIF/fecha pequeña).
 * - `text` con "|" separa descripción (izquierda) e importe (alineado a la derecha).
 * - `align`: "c" centrado; "l" izquierda (por defecto).
 */
export interface MixedLine {
  text: string;
  size?: number;
  bold?: boolean;
  align?: "c" | "l";
}

export async function renderMixedReceipt(lines: MixedLine[], d: Degrade = {}, width = 640): Promise<Buffer> {
  let y = 70;
  const parts: string[] = [];
  for (const { text, size = 24, bold = false, align = "l" } of lines) {
    const weight = bold ? 700 : 400;
    if (text) {
      if (text.includes("|")) {
        const [l, r] = text.split("|");
        parts.push(
          `<text x="50" y="${y}" font-size="${size}" font-weight="${weight}" xml:space="preserve">${esc(l)}</text>` +
            `<text x="${width - 50}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="end">${esc(r)}</text>`,
        );
      } else if (align === "c") {
        parts.push(`<text x="${width / 2}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="middle" xml:space="preserve">${esc(text)}</text>`);
      } else {
        parts.push(`<text x="50" y="${y}" font-size="${size}" font-weight="${weight}" xml:space="preserve">${esc(text)}</text>`);
      }
    }
    y += (text ? size : 12) + 16;
  }
  const height = y + 50;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${PAPER}"/><g font-family="Courier New, DejaVu Sans Mono, Liberation Mono, monospace" fill="${d.ink ?? "#222"}">${parts.join("")}</g></svg>`;
  return degrade(svg, width, height, d);
}
