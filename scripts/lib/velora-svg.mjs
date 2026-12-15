// Composiciones SVG del logo de Velora. Cada función devuelve un SVG completo y autónomo:
// sin <text>, sin fuentes y sin imágenes incrustadas. La geometría vive en
// src/components/brand/velora-geometry.ts (la comparten los componentes de la app).

import {
  LETTERS,
  MARK_BOX,
  TILE,
  V_FOLD,
  V_LEFT,
  V_LEFT_CUT,
  V_RIGHT,
  WAVE,
  WORD_BOX,
} from "../../src/components/brand/velora-geometry.ts";

export const NAVY = "#012a6c";
export const WHITE = "#ffffff";

const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? "" : ` stop-opacity="${a}"`}/>`).join("");
const linear = (id, [x1, y1, x2, y2], list) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const radial = (id, [cx, cy, r], color, alpha) =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops([[0, color, alpha], [0.35, color, +(alpha * 0.72).toFixed(2)], [0.7, color, +(alpha * 0.2).toFixed(2)], [1, color, 0]])}</radialGradient>`;

const BACKGROUND_DEFS = [
  linear("fondo-g", [81, 81, 699, 699], [[0, "#14d0ca"], [0.15, "#0cc0c3"], [0.38, "#059fbc"], [0.6, "#017fb5"], [0.78, "#006aab"], [1, "#00529f"]]),
  radial("fondo-luz", [25, 900, 300], "#08c4c8", 0.85),
  radial("fondo-sombra", [470, 500, 520], "#00305f", 0.6),
  linear("onda-g", [60, 1000, 960, 760], [[0, "#0284b2"], [0.2, "#02659a"], [0.38, "#014884"], [0.55, "#013473"], [0.7, "#012c6b"], [0.85, "#012f72"], [1, "#023880"]]),
  radial("onda-luz", [1030, 575, 380], "#0055a6", 0.75),
  radial("onda-base", [520, 1060, 330], "#016cab", 0.6),
].join("");

const LEFT_STOPS = [[0, "#fdfdfd"], [0.25, "#effbfc"], [0.41, "#d8f8f8"], [0.53, "#c0f6f5"], [0.63, "#9eeeee"], [0.8, "#6aeae8"], [0.9, "#38dcda"], [1, "#14d6d7"]];
const MARK_DEFS = [
  linear("izq-g", [291, 360, 403, 610], LEFT_STOPS),
  linear("der-g", [424, 613, 844, 219], [[0, "#f1f8fd"], [0.12, "#dcf3fa"], [0.3, "#b7f1f9"], [0.42, "#9cf2f3"], [0.6, "#73f1ed"], [0.8, "#54ede4"], [1, "#66f7e8"]]),
  radial("der-azul", [655, 560, 195], "#2fbdf8", 0.95),
  radial("der-turquesa", [715, 425, 120], "#22d0de", 0.75),
].join("");

/** Fondo a sangre de 1024×1024 en dos capas: degradado y onda. */
const background = () =>
  `<g id="fondo"><path fill="url(#fondo-g)" d="M0 0H1024V1024H0Z"/><path fill="url(#fondo-luz)" d="M0 0H1024V1024H0Z"/><path fill="url(#fondo-sombra)" d="M0 0H1024V1024H0Z"/></g>` +
  `<g id="onda"><path fill="url(#onda-g)" d="${WAVE}"/><path fill="url(#onda-luz)" d="${WAVE}"/><path fill="url(#onda-base)" d="${WAVE}"/></g>`;

const mark = () =>
  `<path id="v-izquierda" fill="url(#izq-g)" d="${V_LEFT}"/>` +
  `<g id="v-derecha"><path fill="url(#der-g)" d="${V_RIGHT}"/><path fill="url(#der-turquesa)" d="${V_RIGHT}"/><path fill="url(#der-azul)" d="${V_RIGHT}"/><path fill="#fff" fill-opacity=".85" d="${V_FOLD}"/></g>`;

const SHADOW_DEFS = `<filter id="sombra-f" x="-30%" y="-30%" width="160%" height="170%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="32"/></filter>`;
const shadow = () =>
  `<g id="sombra" filter="url(#sombra-f)" fill="#001a4d" fill-opacity=".72" transform="translate(0 20)"><path d="${V_LEFT}"/><path d="${V_RIGHT}"/></g>`;

const word = (fill = WHITE) =>
  `<g id="wordmark" fill="${fill}" fill-rule="evenodd">${LETTERS.map(({ id, d }) => `<path id="letra-${id}" d="${d}"/>`).join("")}</g>`;

const svg = (viewBox, defs, body, { title = "Velora", size } = {}) => {
  const [w, h] = size ?? viewBox.slice(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox.join(" ")}" role="img" aria-label="${title}"><title>${title}</title>${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>\n`;
};

/** Coloca contenido escalado para que `box` quede centrada en (cx, cy) con el ancho indicado. */
const place = ([x, y, w, h], cx, cy, width, inner) => {
  const s = width / w;
  return `<g transform="translate(${+(cx - (x + w / 2) * s).toFixed(2)} ${+(cy - (y + h / 2) * s).toFixed(2)}) scale(${+s.toFixed(4)})">${inner}</g>`;
};
const CENTER = 512;
/** El símbolo pesa hacia la izquierda y abajo: este ajuste lo centra a la vista, no por su caja. */
const OPTICAL = { x: 8, y: -4 };
const centeredMark = (width, { withShadow = true } = {}) =>
  place(MARK_BOX, CENTER + OPTICAL.x, CENTER + OPTICAL.y, width, (withShadow ? shadow() : "") + mark());

const clipTile = `<clipPath id="silueta"><path d="${TILE}"/></clipPath>`;
const FULL_DEFS = BACKGROUND_DEFS + MARK_DEFS + SHADOW_DEFS;

/** Logo completo, como el original: icono con símbolo y nombre. Es el SVG maestro. */
export const masterSvg = () =>
  svg([0, 0, 1024, 1024], clipTile + FULL_DEFS, `<g clip-path="url(#silueta)">${background()}${shadow()}${mark()}${word()}</g>`);

/** Icono sin nombre (tamaños pequeños), con esquinas redondeadas y fondo transparente. */
export const iconSvg = ({ width = 780 } = {}) =>
  svg([0, 0, 1024, 1024], clipTile + FULL_DEFS, `<g clip-path="url(#silueta)">${background()}${centeredMark(width)}</g>`);

/** Icono sin nombre a sangre: la tienda o el sistema ponen su propia máscara. */
export const bleedIconSvg = (width) => svg([0, 0, 1024, 1024], FULL_DEFS, background() + centeredMark(width));

/** Icono sin nombre en círculo. */
export const roundIconSvg = (width) =>
  svg([0, 0, 1024, 1024], `<clipPath id="circulo"><circle cx="512" cy="512" r="512"/></clipPath>` + FULL_DEFS, `<g clip-path="url(#circulo)">${background()}${centeredMark(width)}</g>`);

/** Capas del icono adaptativo de Android. */
export const backgroundSvg = () => svg([0, 0, 1024, 1024], BACKGROUND_DEFS, background());
export const foregroundSvg = (width) => svg([0, 0, 1024, 1024], MARK_DEFS + SHADOW_DEFS, centeredMark(width));
export const monochromeSvg = (width, fill = WHITE) =>
  svg([0, 0, 1024, 1024], "", place(MARK_BOX, CENTER + OPTICAL.x, CENTER + OPTICAL.y, width, `<path fill="${fill}" d="${V_LEFT_CUT}"/><path fill="${fill}" d="${V_RIGHT}"/>`));

const pad = ([x, y, w, h], p) => [x - p, y - p, w + 2 * p, h + 2 * p].map((n) => +n.toFixed(1));

/** Símbolo suelto a color para fondos oscuros. */
export const markSvg = () => svg(pad(MARK_BOX, 8), MARK_DEFS, mark());

/** Símbolo suelto a color para fondos claros: el trazo blanco pasa a azul de marca. */
const LIGHT_DEFS =
  linear("izq-g", [240, 300, 430, 615], [[0, "#012a6c"], [0.55, "#0168ab"], [1, "#03a9c4"]]) +
  linear("der-g", [424, 613, 844, 219], [[0, "#0090cf"], [0.45, "#04b3d0"], [1, "#14cfc4"]]);
const lightMark = () => `<path id="v-izquierda" fill="url(#izq-g)" d="${V_LEFT_CUT}"/><path id="v-derecha" fill="url(#der-g)" d="${V_RIGHT}"/>`;
export const markOnLightSvg = () => svg(pad(MARK_BOX, 8), LIGHT_DEFS, lightMark());

/** Símbolo a una tinta. */
export const markMonoSvg = (fill) =>
  svg(pad(MARK_BOX, 8), "", `<path id="v-izquierda" fill="${fill}" d="${V_LEFT_CUT}"/><path id="v-derecha" fill="${fill}" d="${V_RIGHT}"/>`);

/** Solo el nombre. */
export const wordmarkSvg = (fill) => svg(pad(WORD_BOX, 4), "", word(fill));

/** Símbolo y nombre en horizontal. */
export function horizontalSvg({ onDark }) {
  return svg([0, 0, 1210, 260], onDark ? MARK_DEFS : LIGHT_DEFS,
    place(MARK_BOX, 190, 130, 340, onDark ? mark() : lightMark()) + place(WORD_BOX, 800, 136, 760, word(onDark ? WHITE : NAVY)));
}

/**
 * Pieza de cualquier tamaño con el fondo de marca a sangre y el logo centrado.
 * `logo` es el ancho del nombre; el símbolo va encima, en la proporción del original.
 */
export function canvasSvg(width, height, logo) {
  const s = logo / WORD_BOX[2];
  const top = MARK_BOX[1];
  const bottom = WORD_BOX[1] + WORD_BOX[3];
  const tx = width / 2 - (WORD_BOX[0] + WORD_BOX[2] / 2) * s;
  const ty = height / 2 - ((top + bottom) / 2) * s;
  return svg([0, 0, width, height], FULL_DEFS,
    `<g transform="scale(${width / 1024} ${height / 1024})">${background()}</g><g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})">${shadow()}${mark()}${word()}</g>`);
}

/** Solo el fondo de marca, a sangre y sin logo (imágenes para compartir con texto encima). */
export const canvasBackgroundSvg = (width, height) =>
  svg([0, 0, width, height], BACKGROUND_DEFS, `<g transform="scale(${width / 1024} ${height / 1024})">${background()}</g>`);

/** Igual, pero con símbolo y nombre en línea (cabeceras muy apaisadas). */
export function bannerSvg(width, height, logo) {
  const s = logo / 1210;
  return svg([0, 0, width, height], FULL_DEFS,
    `<g transform="scale(${width / 1024} ${height / 1024})">${background()}</g><g transform="translate(${((width - logo) / 2).toFixed(2)} ${((height - 260 * s) / 2).toFixed(2)}) scale(${s.toFixed(4)})">` +
      place(MARK_BOX, 190, 130, 340, shadow() + mark()) + place(WORD_BOX, 800, 136, 760, word()) + "</g>");
}
