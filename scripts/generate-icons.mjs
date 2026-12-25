// Genera los SVG, los iconos y las piezas para redes de Velora a partir de la geometría del logo
// (src/components/brand/velora-geometry.ts) y sus composiciones (scripts/lib/velora-svg.mjs).
//
//   npm run icons
//
// Salidas:
//   public/brand/velora*.svg                    SVG maestro y variantes (color, una tinta, horizontal…)
//   public/brand/{velora-email,og-*}            logo del correo y piezas de las imágenes para compartir
//   public/icons/icon-{192,512}.png             icono "any" (esquinas redondeadas, fondo transparente)
//   public/icons/icon-maskable-{192,512}.png    icono "maskable" (a sangre, símbolo en la zona segura)
//   public/icons/badge-96.png                   insignia monocroma (notificaciones Android)
//   public/icons/shortcut-*.png                 iconos de accesos directos del manifiesto
//   src/app/icon.png, src/app/apple-icon.png (180, opaco), src/app/favicon.ico (16/32/48)
//   public/offline.html, mobile/shell/index.html  logo incrustado (funcionan sin conexión)
//   mobile/assets/*                             originales para @capacitor/assets (opcional)
//   android/…/res, ios/…/Assets.xcassets         iconos y splash nativos (si existen los proyectos)
//   docs/marca/{redes,tienda,media}             piezas listas para subir

import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import * as velora from "./lib/velora-svg.mjs";

const root = path.resolve(import.meta.dirname, "..");
const p = (...parts) => path.join(root, ...parts);

const BG_LIGHT = "#ffffff";
const BG_DARK = "#080c18";

const ICON = velora.iconSvg();
/** Ancho del símbolo (de 1024) para que quepa en la zona segura de cada máscara. */
const MASKABLE = velora.bleedIconSvg(650);
const BLEED = velora.bleedIconSvg(740);
const ROUND = velora.roundIconSvg(690);
/** Icono adaptativo de Android: zona segura de 66/108. */
const ADAPTIVE_WIDTH = 490;
const FOREGROUND = velora.foregroundSvg(ADAPTIVE_WIDTH);
const MONOCHROME = velora.monochromeSvg(ADAPTIVE_WIDTH);
const BADGE = velora.monochromeSvg(940);

/**
 * Accesos directos: fondo de marca con un glifo de lucide (24×24, trazo 2).
 * Glifos: scan-line, plus, trending-up (ISC, lucide.dev).
 */
const GLYPHS = {
  scan: ["M3 7V5a2 2 0 0 1 2-2h2", "M17 3h2a2 2 0 0 1 2 2v2", "M21 17v2a2 2 0 0 1-2 2h-2", "M7 21H5a2 2 0 0 1-2-2v-2", "M7 12h10"],
  add: ["M5 12h14", "M12 5v14"],
  invest: ["M16 7h6v6", "m22 7-8.5 8.5-5-5L2 17"],
};

function shortcutSvg(glyph) {
  const paths = GLYPHS[glyph].map((d) => `<path d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0cb8c4"/><stop offset="1" stop-color="#00529f"/></linearGradient></defs>
  <rect width="40" height="40" rx="11" fill="url(#g)"/>
  <g transform="translate(9.2 9.2) scale(0.9)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}

/** Pantalla de arranque: color de fondo + icono centrado. */
function splashSvg(width, height, bg, markRatio = 0.2) {
  const m = Math.round(Math.min(width, height) * markRatio);
  const x = Math.round((width - m) / 2);
  const y = Math.round((height - m) / 2);
  const icon = ICON.replace("<svg ", `<svg x="${x}" y="${y}" `).replace('width="1024" height="1024"', `width="${m}" height="${m}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${bg}"/>${icon}</svg>`;
}

/** Rasteriza a `width` px de ancho; los SVG más pequeños que la salida suben de densidad para no perder nitidez. */
function raster(svg, width, height) {
  const intrinsic = Number(/^<svg[^>]*\swidth="([\d.]+)"/.exec(svg)[1]);
  const density = Math.max(72, Math.ceil((width / intrinsic) * 72));
  return sharp(Buffer.from(svg), { density }).resize(width, height, height ? { fit: "fill" } : undefined);
}

async function png(svg, width, file, { opaque = false, alpha = false, height } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  let img = raster(svg, width, height);
  if (opaque) img = img.flatten({ background: BG_LIGHT });
  if (alpha) img = img.ensureAlpha();
  await img.png({ compressionLevel: 9 }).toFile(file);
  return file;
}

async function jpg(svg, width, file) {
  await mkdir(path.dirname(file), { recursive: true });
  await raster(svg, width).flatten({ background: BG_DARK }).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toFile(file);
  return file;
}

async function text(content, file) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return file;
}

const pngBuffer = (svg, size) => raster(svg, size).png({ compressionLevel: 9 }).toBuffer();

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

// ── SVG ──────────────────────────────────────────────────────────────────────
const brand = p("public", "brand");
const vectors = {
  velora: velora.masterSvg(),
  "velora-icon": ICON,
  "velora-mark": velora.markSvg(),
  "velora-mark-on-light": velora.markOnLightSvg(),
  "velora-mark-white": velora.markMonoSvg(velora.WHITE),
  "velora-mark-black": velora.markMonoSvg("#000000"),
  "velora-wordmark-white": velora.wordmarkSvg(velora.WHITE),
  "velora-wordmark-navy": velora.wordmarkSvg(velora.NAVY),
  "velora-horizontal-on-dark": velora.horizontalSvg({ onDark: true }),
  "velora-horizontal-on-light": velora.horizontalSvg({ onDark: false }),
};
for (const [name, content] of Object.entries(vectors)) await out(text(content, path.join(brand, `${name}.svg`)));

// Los clientes de correo no muestran SVG; las imágenes para compartir se componen con mapas de bits.
await out(png(ICON, 144, path.join(brand, "velora-email.png")));
await out(png(ICON, 512, path.join(brand, "velora-icon.png")));
await out(jpg(velora.canvasBackgroundSvg(1200, 630), 1200, path.join(brand, "og-background.jpg")));
await out(png(vectors["velora-mark"], 900, path.join(brand, "og-mark.png")));
await out(png(vectors["velora-wordmark-white"], 700, path.join(brand, "og-wordmark.png")));

// ── Web / PWA ────────────────────────────────────────────────────────────────
for (const size of [192, 512]) {
  await out(png(ICON, size, p("public", "icons", `icon-${size}.png`)));
  // Zona segura maskable: círculo de radio 40 %.
  await out(png(MASKABLE, size, p("public", "icons", `icon-maskable-${size}.png`), { opaque: true }));
}
await out(png(BADGE, 96, p("public", "icons", "badge-96.png")));
for (const [name, glyph] of [
  ["shortcut-scan", "scan"],
  ["shortcut-add", "add"],
  ["shortcut-invest", "invest"],
]) {
  await out(png(shortcutSvg(glyph), 96, p("public", "icons", `${name}-96.png`)));
}

await out(png(ICON, 192, p("src", "app", "icon.png")));
// iOS no admite transparencia y aplica su propia máscara redondeada.
await out(png(BLEED, 180, p("src", "app", "apple-icon.png"), { opaque: true }));
await out(ico(velora.iconSvg({ width: 860 }), [16, 32, 48], p("src", "app", "favicon.ico")));

// Páginas que se abren sin red: el logo va dentro del HTML.
for (const file of [p("public", "offline.html"), p("mobile", "shell", "index.html")]) {
  const html = await readFile(file, "utf8");
  const pattern = /(<img class="mark"[^>]*src=")data:[^"]+(")/;
  if (!pattern.test(html)) throw new Error(`Falta el logo incrustado en ${file}`);
  const uri = `data:image/svg+xml;base64,${Buffer.from(ICON).toString("base64")}`;
  await out(text(html.replace(pattern, (_, before, after) => before + uri + after), file));
}

// ── Originales para Capacitor (@capacitor/assets, opcional) ─────────────────
const assets = p("mobile", "assets");
await out(png(BLEED, 1024, path.join(assets, "icon.png"), { opaque: true }));
await out(png(BLEED, 1024, path.join(assets, "icon-only.png"), { opaque: true }));
await out(png(FOREGROUND, 1024, path.join(assets, "icon-foreground.png")));
await out(png(velora.backgroundSvg(), 1024, path.join(assets, "icon-background.png"), { opaque: true }));
await out(png(splashSvg(2732, 2732, BG_LIGHT, 0.14), 2732, path.join(assets, "splash.png")));
await out(png(splashSvg(2732, 2732, BG_DARK, 0.14), 2732, path.join(assets, "splash-dark.png")));

// ── Android (si existe el proyecto nativo) ──────────────────────────────────
const res = p("android", "app", "src", "main", "res");
if (await exists(res)) {
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(densities)) {
    const dir = path.join(res, `mipmap-${d}`);
    await out(png(ICON, Math.round(48 * k), path.join(dir, "ic_launcher.png")));
    await out(png(ROUND, Math.round(48 * k), path.join(dir, "ic_launcher_round.png")));
    // Capas del icono adaptativo (Android 8+) y silueta de los iconos temáticos (Android 13+).
    const layer = Math.round(108 * k);
    await out(png(velora.backgroundSvg(), layer, path.join(dir, "ic_launcher_background.png"), { opaque: true }));
    await out(png(FOREGROUND, layer, path.join(dir, "ic_launcher_foreground.png")));
    await out(png(MONOCHROME, layer, path.join(dir, "ic_launcher_monochrome.png")));
    // Avisos: silueta blanca de 24 dp para la barra de estado.
    await out(png(BADGE, Math.round(24 * k), path.join(res, `drawable-${d}`, "ic_stat_velora.png")));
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
  await out(png(BLEED, 1024, path.join(xcassets, "AppIcon.appiconset", "AppIcon-512@2x.png"), { opaque: true }));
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

// ── Redes, tienda y prensa (no se publican con la web) ──────────────────────
const kit = (...parts) => p("docs", "marca", ...parts);
// Avatar: las redes lo recortan en círculo, por eso el logo completo va más pequeño que en el original.
await out(png(velora.canvasSvg(1080, 1080, 720), 1080, kit("redes", "avatar-1080.png"), { opaque: true }));
await out(png(BLEED, 1080, kit("redes", "avatar-simbolo-1080.png"), { opaque: true }));
for (const [name, width, height, logo] of [
  ["post-cuadrado-1080x1080", 1080, 1080, 800],
  ["post-vertical-1080x1350", 1080, 1350, 800],
  ["historia-1080x1920", 1080, 1920, 800],
]) {
  await out(png(velora.canvasSvg(width, height, logo), width, kit("redes", `${name}.png`), { opaque: true }));
}
for (const [name, width, height, logo] of [
  ["enlace-1200x630", 1200, 630, 900],
  ["cabecera-x-1500x500", 1500, 500, 860],
  ["cabecera-facebook-1640x624", 1640, 624, 960],
  ["cabecera-linkedin-1584x396", 1584, 396, 780],
  // Zona segura de YouTube en todos los dispositivos: 1546×423 centrados.
  ["banner-youtube-2560x1440", 2560, 1440, 1240],
]) {
  await out(png(velora.bannerSvg(width, height, logo), width, kit("redes", `${name}.png`), { opaque: true }));
}
// Google Play pide un PNG de 32 bits, con canal alfa aunque no haya nada transparente.
await out(png(BLEED, 512, kit("tienda", "google-play-icono-512.png"), { opaque: true, alpha: true }));
await out(png(velora.bannerSvg(1024, 500, 800), 1024, kit("tienda", "google-play-grafico-1024x500.png"), { opaque: true }));
await out(png(BLEED, 1024, kit("tienda", "app-store-icono-1024.png"), { opaque: true }));
await out(png(vectors.velora, 2048, kit("media", "velora-2048.png")));
for (const name of ["velora-mark", "velora-mark-on-light", "velora-mark-white", "velora-mark-black", "velora-horizontal-on-dark", "velora-horizontal-on-light"]) {
  await out(png(vectors[name], 2048, kit("media", `${name}-2048.png`)));
}

console.log(`Iconos generados (${written.length}):\n  ` + written.join("\n  "));
