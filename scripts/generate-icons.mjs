// Genera todos los iconos de Caudal a partir del símbolo de marca
// (el mismo dibujo que src/components/brand/logo.tsx).
//
//   node scripts/generate-icons.mjs        (npm run icons)
//
// Salidas:
//   public/icons/icon-{192,512}.png             icono "any" (forma orgánica, fondo transparente)
//   public/icons/icon-maskable-{192,512}.png    icono "maskable" (fondo de marca a sangre, dibujo en el 80 % central)
//   public/icons/badge-96.png                   insignia monocroma (notificaciones Android)
//   public/icons/shortcut-*.png                 iconos de accesos directos del manifiesto
//   src/app/icon.svg, src/app/apple-icon.png (180, opaco), src/app/favicon.ico (16/32/48)
//   mobile/assets/*                             originales para @capacitor/assets (opcional)
//   android/…/res, ios/…/Assets.xcassets         iconos y splash nativos (si existen los proyectos)

import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const p = (...parts) => path.join(root, ...parts);

const BG_LIGHT = "#ffffff";
const BG_DARK = "#080c18";

const GRADIENT = (id, units = "userSpaceOnUse") =>
  units === "userSpaceOnUse"
    ? `<linearGradient id="${id}" x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse"><stop stop-color="#22d3ee"/><stop offset="0.55" stop-color="#00b4d8"/><stop offset="1" stop-color="#0077b6"/></linearGradient>`
    : `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#22d3ee"/><stop offset="0.55" stop-color="#00b4d8"/><stop offset="1" stop-color="#0077b6"/></linearGradient>`;

/** Forma orgánica del símbolo (cuadrado suave) en una rejilla de 40×40. */
const SHAPE =
  "M20 1.5c7.4 0 12.6 1.3 15.4 4.1S39.5 12.6 39.5 20s-1.3 11.6-4.1 14.4S27.4 38.5 20 38.5 7.4 37.2 4.6 34.4.5 27.4.5 20 1.8 8.4 4.6 5.6 12.6 1.5 20 1.5Z";
const WAVE_TOP = "M9.5 16.2c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0";
const WAVE_BOTTOM = "M9.5 24.4c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0";

/** Las dos corrientes, escaladas respecto al centro (20,20). */
function waves({ scale = 1, color = "#fff", secondOpacity = 0.68 } = {}) {
  const t = `translate(20 20) scale(${scale}) translate(-20 -20)`;
  return `<g transform="${t}" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round">
    <path d="${WAVE_TOP}"/>
    <path d="${WAVE_BOTTOM}" stroke-opacity="${secondOpacity}"/>
  </g>`;
}

/** Símbolo completo con margen opcional (en unidades de la rejilla de 40). */
function markSvg(pad = 0) {
  const s = 40 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${s} ${s}" fill="none">
  <defs>${GRADIENT("g")}</defs>
  <path d="${SHAPE}" fill="url(#g)"/>
  ${waves()}
</svg>`;
}

/** Fondo de marca a sangre + corrientes (maskable, apple-touch, icono nativo). */
function fullBleedSvg(scale) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs>${GRADIENT("g", "objectBoundingBox")}</defs>
  <rect width="40" height="40" fill="url(#g)"/>
  ${waves({ scale })}
</svg>`;
}

/** Solo las corrientes sobre transparente (capa frontal adaptativa / insignia). */
function wavesOnlySvg(scale, { solid = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  ${waves({ scale, secondOpacity: solid ? 1 : 0.68 })}
</svg>`;
}

function gradientSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs>${GRADIENT("g", "objectBoundingBox")}</defs>
  <rect width="40" height="40" fill="url(#g)"/>
</svg>`;
}

/** Icono redondo (ic_launcher_round de Android antiguos). */
function roundSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs>${GRADIENT("g", "objectBoundingBox")}</defs>
  <circle cx="20" cy="20" r="20" fill="url(#g)"/>
  ${waves({ scale: 0.82 })}
</svg>`;
}

/**
 * Accesos directos: forma de marca con un glifo de lucide (24×24, trazo 2).
 * Glifos: scan-line, plus, trending-up (ISC, lucide.dev).
 */
const GLYPHS = {
  scan: ["M3 7V5a2 2 0 0 1 2-2h2", "M17 3h2a2 2 0 0 1 2 2v2", "M21 17v2a2 2 0 0 1-2 2h-2", "M7 21H5a2 2 0 0 1-2-2v-2", "M7 12h10"],
  add: ["M5 12h14", "M12 5v14"],
  invest: ["M16 7h6v6", "m22 7-8.5 8.5-5-5L2 17"],
};

function shortcutSvg(glyph) {
  const paths = GLYPHS[glyph].map((d) => `<path d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs>${GRADIENT("g")}</defs>
  <path d="${SHAPE}" fill="url(#g)"/>
  <g transform="translate(9.2 9.2) scale(0.9)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
</svg>`;
}

/** Pantalla de arranque: color de fondo + símbolo centrado. */
function splashSvg(width, height, bg, markRatio = 0.2) {
  const m = Math.round(Math.min(width, height) * markRatio);
  const x = Math.round((width - m) / 2);
  const y = Math.round((height - m) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${bg}"/>
  <svg x="${x}" y="${y}" width="${m}" height="${m}" viewBox="0 0 40 40" fill="none">
    <defs>${GRADIENT("g")}</defs>
    <path d="${SHAPE}" fill="url(#g)"/>
    ${waves()}
  </svg>
</svg>`;
}

async function png(svg, size, file, { opaque = false, height } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  const h = height ?? size;
  // Los SVG en rejilla de 40 se rasterizan a la densidad justa; los que ya traen tamaño en píxeles, a 72 dpi.
  const intrinsic = /^<svg[^>]*\swidth="/.test(svg);
  const density = intrinsic ? 72 : Math.ceil((Math.max(size, h) / 40) * 72);
  let img = sharp(Buffer.from(svg), { density }).resize(size, h, {
    fit: "fill",
  });
  if (opaque) img = img.flatten({ background: BG_LIGHT });
  await img.png({ compressionLevel: 9 }).toFile(file);
  return file;
}

async function pngBuffer(svg, size) {
  return sharp(Buffer.from(svg), { density: Math.ceil((size / 40) * 72 * 2) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** ICO con varias resoluciones (imágenes PNG embebidas, Windows Vista+ y todos los navegadores). */
async function ico(svg, sizes, file) {
  const images = await Promise.all(sizes.map((s) => pngBuffer(svg, s)));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  images.forEach((buf, i) => {
    const e = Buffer.alloc(16);
    const s = sizes[i] >= 256 ? 0 : sizes[i];
    e.writeUInt8(s, 0);
    e.writeUInt8(s, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += buf.length;
    entries.push(e);
  });
  await writeFile(file, Buffer.concat([header, ...entries, ...images]));
  return file;
}

async function exists(dir) {
  try {
    return (await stat(dir)).isDirectory();
  } catch {
    return false;
  }
}

const written = [];
const out = async (promise) => written.push(path.relative(root, await promise));

// ── Web / PWA ────────────────────────────────────────────────────────────────
await mkdir(p("public", "icons"), { recursive: true });
for (const size of [192, 512]) {
  await out(png(markSvg(1.5), size, p("public", "icons", `icon-${size}.png`)));
  // Zona segura maskable: círculo de radio 40 %. Las corrientes a 0,82 quedan en ~31 %.
  await out(png(fullBleedSvg(0.82), size, p("public", "icons", `icon-maskable-${size}.png`), { opaque: true }));
}
await out(png(wavesOnlySvg(1.3, { solid: true }), 96, p("public", "icons", "badge-96.png")));
for (const [name, glyph] of [
  ["shortcut-scan", "scan"],
  ["shortcut-add", "add"],
  ["shortcut-invest", "invest"],
]) {
  await out(png(shortcutSvg(glyph), 96, p("public", "icons", `${name}-96.png`)));
}

await writeFile(p("src", "app", "icon.svg"), markSvg(0) + "\n");
written.push("src/app/icon.svg");
// iOS no admite transparencia y aplica su propia máscara redondeada.
await out(png(fullBleedSvg(0.92), 180, p("src", "app", "apple-icon.png"), { opaque: true }));
await out(ico(markSvg(0), [16, 32, 48], p("src", "app", "favicon.ico")));

// ── Originales para Capacitor (@capacitor/assets, opcional) ─────────────────
const assets = p("mobile", "assets");
await out(png(fullBleedSvg(0.92), 1024, path.join(assets, "icon.png"), { opaque: true }));
await out(png(fullBleedSvg(0.92), 1024, path.join(assets, "icon-only.png"), { opaque: true }));
// Capa frontal adaptativa: zona segura de 66/108 → corrientes a 0,72.
await out(png(wavesOnlySvg(0.72), 1024, path.join(assets, "icon-foreground.png")));
await out(png(gradientSvg(), 1024, path.join(assets, "icon-background.png"), { opaque: true }));
await out(png(splashSvg(2732, 2732, BG_LIGHT, 0.14), 2732, path.join(assets, "splash.png")));
await out(png(splashSvg(2732, 2732, BG_DARK, 0.14), 2732, path.join(assets, "splash-dark.png")));

// ── Android (si existe el proyecto nativo) ──────────────────────────────────
const res = p("android", "app", "src", "main", "res");
if (await exists(res)) {
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(densities)) {
    const dir = path.join(res, `mipmap-${d}`);
    await out(png(fullBleedSvg(0.82), Math.round(48 * k), path.join(dir, "ic_launcher.png"), { opaque: true }));
    await out(png(roundSvg(), Math.round(48 * k), path.join(dir, "ic_launcher_round.png")));
    await out(png(wavesOnlySvg(0.72), Math.round(108 * k), path.join(dir, "ic_launcher_foreground.png")));
  }
  // Splash: se regeneran con las mismas dimensiones que las del proyecto, claro y oscuro (-night).
  const dirs = (await readdir(res)).filter((d) => /^drawable(-(port|land)-\w+)?$/.test(d));
  for (const d of dirs) {
    const file = path.join(res, d, "splash.png");
    let meta;
    try {
      meta = await sharp(file).metadata();
    } catch {
      continue;
    }
    const { width, height } = meta;
    await out(png(splashSvg(width, height, BG_LIGHT, 0.22), width, file, { height }));
    // Android exige este orden: orientación, después "night" y por último la densidad.
    const night = d === "drawable" ? "drawable-night" : d.replace(/^drawable-(port|land)-/, "drawable-$1-night-");
    await out(png(splashSvg(width, height, BG_DARK, 0.22), width, path.join(res, night, "splash.png"), { height }));
  }
}

// ── iOS (si existe el proyecto nativo) ──────────────────────────────────────
const xcassets = p("ios", "App", "App", "Assets.xcassets");
if (await exists(xcassets)) {
  await out(png(fullBleedSvg(0.92), 1024, path.join(xcassets, "AppIcon.appiconset", "AppIcon-512@2x.png"), { opaque: true }));
  const splash = path.join(xcassets, "Splash.imageset");
  for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
    await out(png(splashSvg(2732, 2732, BG_LIGHT, 0.14), 2732, path.join(splash, name)));
  }
  for (const name of ["splash-dark-2732x2732.png", "splash-dark-2732x2732-1.png", "splash-dark-2732x2732-2.png"]) {
    await out(png(splashSvg(2732, 2732, BG_DARK, 0.14), 2732, path.join(splash, name)));
  }
  const dark = [{ appearance: "luminosity", value: "dark" }];
  const contents = {
    images: [
      { idiom: "universal", filename: "splash-2732x2732-2.png", scale: "1x" },
      { idiom: "universal", filename: "splash-dark-2732x2732-2.png", scale: "1x", appearances: dark },
      { idiom: "universal", filename: "splash-2732x2732-1.png", scale: "2x" },
      { idiom: "universal", filename: "splash-dark-2732x2732-1.png", scale: "2x", appearances: dark },
      { idiom: "universal", filename: "splash-2732x2732.png", scale: "3x" },
      { idiom: "universal", filename: "splash-dark-2732x2732.png", scale: "3x", appearances: dark },
    ],
    info: { version: 1, author: "xcode" },
  };
  await writeFile(path.join(splash, "Contents.json"), JSON.stringify(contents, null, 2) + "\n");
  written.push(path.relative(root, path.join(splash, "Contents.json")));
}

console.log(`Iconos generados (${written.length}):\n  ` + written.join("\n  "));
