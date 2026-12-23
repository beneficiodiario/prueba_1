/**
 * Dibujo de los marcos de perfil: SVG original y propio (viewBox 0 0 100 100) alrededor de una
 * foto circular de radio `PHOTO_R`. Módulo puro y sin hooks: lo usa el componente de la app y la
 * imagen para compartir (`next/og`), así que solo devuelve elementos SVG intrínsecos y colores
 * literales (sin variables CSS ni clases).
 *
 * `detail` = false para tamaños pequeños (cabecera de 32 px): menos piezas y más gruesas.
 */
import type { ReactElement, ReactNode } from "react";
import type { FrameId } from "../catalog";

/** Radio de la foto cuando hay marco (la banda del marco va de 39 a 50). */
export const PHOTO_R = 39.5;
/** Margen de la foto respecto a la caja, en fracción del lado. */
export const PHOTO_INSET = (50 - PHOTO_R) / 100;

const BAND_R = 44.25;
const BAND_W = 10.5;

export interface FrameArtOptions {
  /** Prefijo único para los ids de degradados y filtros. */
  uid: string;
  detail: boolean;
}

/* ───────────── Geometría ───────────── */

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Punto a radio `r` y ángulo `deg` (0° arriba, sentido horario) desde el centro (50, 50). */
function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r2(50 + r * Math.cos(a)), r2(50 + r * Math.sin(a))];
}

/** Sector de corona entre radios r1 < r2 y ángulos a0 < a1. */
function sector(rIn: number, rOut: number, a0: number, a1: number): string {
  const large = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = polar(rOut, a0);
  const [x1, y1] = polar(rOut, a1);
  const [x2, y2] = polar(rIn, a1);
  const [x3, y3] = polar(rIn, a0);
  return `M${x0} ${y0}A${rOut} ${rOut} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${rIn} ${rIn} 0 ${large} 0 ${x3} ${y3}Z`;
}

/** Circunferencia ondulada: r(θ) = r + amp·sen(n·θ + fase). */
function wave(r: number, amp: number, n: number, phase = 0): string {
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const deg = (i / 120) * 360;
    const rr = r + amp * Math.sin((n * deg * Math.PI) / 180 + phase);
    const [x, y] = polar(rr, deg);
    pts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
  }
  return `${pts.join("")}Z`;
}

function ids(uid: string) {
  return { a: `${uid}-a`, b: `${uid}-b`, c: `${uid}-c`, f: `${uid}-f` };
}

function linear(id: string, stops: [number, string, number?][], x2 = 1, y2 = 1): ReactElement {
  return (
    <linearGradient key={id} id={id} x1="0" y1="0" x2={x2} y2={y2}>
      {stops.map(([o, c, op]) => (
        <stop key={o} offset={o} stopColor={c} stopOpacity={op ?? 1} />
      ))}
    </linearGradient>
  );
}

/** Banda completa del marco. */
function band(stroke: string, key = "band", width = BAND_W, r = BAND_R): ReactElement {
  return <circle key={key} cx="50" cy="50" r={r} fill="none" stroke={stroke} strokeWidth={width} />;
}

/** Filetes fino interior/exterior que separan el marco de la foto y del fondo. */
function edges(inner: string, outer: string, key = "edges"): ReactElement {
  return (
    <g key={key}>
      <circle cx="50" cy="50" r={39.4} fill="none" stroke={inner} strokeWidth={0.9} />
      <circle cx="50" cy="50" r={49.4} fill="none" stroke={outer} strokeWidth={0.9} />
    </g>
  );
}

/** Medallón en el borde (abajo a la derecha por defecto) con un icono dentro (coordenadas locales ±8). */
function medal(fill: string, ring: string, children: ReactNode, deg = 135, key = "medal"): ReactElement {
  const [cx, cy] = polar(40.5, deg);
  return (
    <g key={key} transform={`translate(${cx} ${cy})`}>
      <circle r="11.2" fill={ring} />
      <circle r="9.4" fill={fill} />
      {children}
    </g>
  );
}

function at(deg: number, r: number, rotate: boolean, scale: number, children: ReactNode, key: string): ReactElement {
  const [x, y] = polar(r, deg);
  return (
    <g key={key} transform={`translate(${x} ${y})${rotate ? ` rotate(${deg})` : ""} scale(${scale})`}>
      {children}
    </g>
  );
}

/* ───────────── Formas ───────────── */

const STAR = "M0 -5L1.47 -2.02L4.76 -1.55L2.38 0.77L2.94 4.05L0 2.5L-2.94 4.05L-2.38 0.77L-4.76 -1.55L-1.47 -2.02Z";
const HEART = "M0 3.4C-3.4 1.1 -4.6 -0.4 -4.6 -1.8C-4.6 -3.3 -3.2 -4.3 -1.9 -4C-1 -3.8 -0.4 -3.2 0 -2.6C0.4 -3.2 1 -3.8 1.9 -4C3.2 -4.3 4.6 -3.3 4.6 -1.8C4.6 -0.4 3.4 1.1 0 3.4Z";
const HOLLY =
  "M-6 0Q-4.6 -2.8 -3 -1.7Q-2.2 -3.6 -0.4 -2.4Q0.6 -3.9 2.2 -2.3Q3.6 -3 4.2 -1.2Q5.4 -0.8 6 0Q5.4 0.8 4.2 1.2Q3.6 3 2.2 2.3Q0.6 3.9 -0.4 2.4Q-2.2 3.6 -3 1.7Q-4.6 2.8 -6 0Z";
const BAT =
  "M0 -1.2C0.6 -2.8 1.6 -2.9 2 -1.7C3.6 -3.6 5.8 -3.6 7.2 -1.2C5.8 -1.5 4.8 -0.5 4.6 1C3.8 0 2.8 0 2.1 1.2C1.4 0.5 0.6 0.6 0 1.7C-0.6 0.6 -1.4 0.5 -2.1 1.2C-2.8 0 -3.8 0 -4.6 1C-4.8 -0.5 -5.8 -1.5 -7.2 -1.2C-5.8 -3.6 -3.6 -3.6 -2 -1.7C-1.6 -2.9 -0.6 -2.8 0 -1.2Z";
const LEAF = "M-3.4 0C-1.8 -1.7 1.8 -1.7 3.4 0C1.8 1.7 -1.8 1.7 -3.4 0Z";
const SPARKLE = "M0 -4.5C0.5 -1 1 -0.5 4.5 0C1 0.5 0.5 1 0 4.5C-0.5 1 -1 0.5 -4.5 0C-1 -0.5 -0.5 -1 0 -4.5Z";

function snowflake(key: string, x: number, y: number, s: number): ReactElement {
  return (
    <g key={key} transform={`translate(${x} ${y}) scale(${s})`} stroke="#ffffff" strokeWidth={0.9} strokeLinecap="round">
      <path d="M0 -3V3M-2.6 -1.5L2.6 1.5M-2.6 1.5L2.6 -1.5" />
    </g>
  );
}

/* ───────────── Marcos ───────────── */

type Painter = (o: FrameArtOptions) => ReactElement;

const PAINTERS: Record<Exclude<FrameId, "ninguno">, Painter> = {
  /* Gratis */
  cian: ({ uid }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#67e8f9"], [0.5, "#00b4d8"], [1, "#0077b6"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#005f92")}
      </g>
    );
  },
  oceano: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#0096c7"], [1, "#063049"]], 0, 1)}</defs>
        {band(`url(#${g.a})`)}
        <path d={wave(45.2, 1.5, detail ? 12 : 8)} fill="none" stroke="#a5f3fc" strokeOpacity={0.8} strokeWidth={detail ? 1.4 : 2.4} />
        {detail && <path d={wave(41.8, 1.1, 12, Math.PI)} fill="none" stroke="#67e8f9" strokeOpacity={0.45} strokeWidth={1} />}
        {edges("#ffffff", "#063049")}
      </g>
    );
  },
  punteado: ({ detail }) => {
    const n = detail ? 24 : 12;
    return (
      <g>
        <circle cx="50" cy="50" r={BAND_R} fill="none" stroke="#00b4d8" strokeOpacity={0.3} strokeWidth={detail ? 1.2 : 2} />
        {Array.from({ length: n }, (_, i) => {
          const [x, y] = polar(BAND_R, (i * 360) / n);
          return <circle key={i} cx={x} cy={y} r={detail ? 2.6 : 3.9} fill={i % 2 ? "#0077b6" : "#22d3ee"} />;
        })}
      </g>
    );
  },

  /* Niveles */
  marea: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#67e8f9"], [1, "#0096c7"]])}</defs>
        {band(`url(#${g.a})`)}
        <path d={wave(44.3, 1.8, detail ? 10 : 7)} fill="none" stroke="#ffffff" strokeOpacity={0.9} strokeWidth={detail ? 1.8 : 3} />
        {edges("#ffffff", "#0077b6")}
      </g>
    );
  },
  oleaje: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#2dd4bf"], [1, "#1d4ed8"]])}</defs>
        {band(`url(#${g.a})`)}
        <path d={wave(detail ? 46 : 44.3, 1.9, detail ? 14 : 8)} fill="none" stroke="#a5f3fc" strokeWidth={detail ? 1.6 : 3} />
        {detail && <path d={wave(42.6, 1.5, 14, Math.PI)} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={1.3} />}
        {edges("#ffffff", "#1e3a8a")}
      </g>
    );
  },
  caudal: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#22d3ee"], [1, "#1e1b4b"]])}</defs>
        {band(`url(#${g.a})`)}
        <path d={wave(detail ? 47 : 44.3, 1.7, detail ? 18 : 9)} fill="none" stroke="#67e8f9" strokeWidth={detail ? 1.5 : 2.8} />
        {detail && <path d={wave(44.3, 1.7, 18, 2)} fill="none" stroke="#ffffff" strokeOpacity={0.9} strokeWidth={1.2} />}
        {detail && <path d={wave(41.8, 1.3, 18, 4)} fill="none" stroke="#a5b4fc" strokeWidth={1.2} />}
        {[0, 72, 144, 216, 288].map((deg) => {
          const [x, y] = polar(detail ? 47 : BAND_R, deg);
          return <circle key={deg} cx={x} cy={y} r={detail ? 2.3 : 3.6} fill="#ffffff" />;
        })}
        {edges("#ffffff", "#1e1b4b")}
      </g>
    );
  },

  /* Hitos */
  "primer-paso": ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#6ee7b7"], [1, "#047857"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#065f46")}
        {detail &&
          medal(
            "#ecfdf5",
            "#047857",
            <g>
              <path d="M0 6V-0.5" stroke="#047857" strokeWidth={1.6} strokeLinecap="round" />
              <path d="M0 0C-1 -4 -4.6 -5 -6 -4.2C-5.4 -1.4 -3 0.4 0 0Z" fill="#10b981" />
              <path d="M0 -0.8C0.6 -4.6 3.6 -6.4 5.8 -5.8C5.6 -2.6 3.2 -0.6 0 -0.8Z" fill="#34d399" />
            </g>,
          )}
      </g>
    );
  },
  cazatickets: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#fcd34d"], [1, "#ea580c"]])}</defs>
        {band(`url(#${g.a})`)}
        <circle cx="50" cy="50" r={BAND_R} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={detail ? 1.4 : 2.2} strokeDasharray={detail ? "2.2 2.4" : "4 4"} />
        {edges("#ffffff", "#9a3412")}
        {detail &&
          medal(
            "#fff7ed",
            "#ea580c",
            <g>
              <path d="M-4 -6H4V5L2.7 4L1.3 5L0 4L-1.3 5L-2.7 4L-4 5Z" fill="#ffffff" stroke="#c2410c" strokeWidth={1.1} strokeLinejoin="round" />
              <path d="M-2.2 -3H2.2M-2.2 -0.6H2.2M-2.2 1.8H0.6" stroke="#c2410c" strokeWidth={0.9} strokeLinecap="round" />
            </g>,
          )}
      </g>
    );
  },
  constante: ({ detail }) => {
    const n = detail ? 30 : 10;
    const gap = detail ? 2.4 : 5;
    return (
      <g>
        {Array.from({ length: n }, (_, i) => {
          const a0 = (i * 360) / n + gap / 2;
          const a1 = ((i + 1) * 360) / n - gap / 2;
          const t = i / (n - 1);
          // De violeta claro a morado intenso: la racha "se llena".
          const light = Math.round(78 - t * 36);
          return <path key={i} d={sector(39.2, 49.5, a0, a1)} fill={`hsl(262 83% ${light}%)`} />;
        })}
        {detail &&
          medal(
            "#faf5ff",
            "#6d28d9",
            <g>
              <path d="M0 -7C2.8 -3.6 5 -1.6 5 1.8C5 5 2.6 7 0 7C-2.6 7 -5 5 -5 1.8C-5 -0.4 -3.6 -2 -2.4 -3C-2.2 -1 -1.4 0 -0.4 0.4C-1 -2.4 -0.6 -5 0 -7Z" fill="#f97316" />
              <path d="M0 1C1.4 2.6 2.2 3.4 2.2 4.6C2.2 5.8 1.2 6.6 0 6.6C-1.2 6.6 -2.2 5.8 -2.2 4.6C-2.2 3.4 -1.2 2.4 0 1Z" fill="#fde047" />
            </g>,
          )}
      </g>
    );
  },
  veterano: ({ uid, detail }) => {
    const g = ids(uid);
    const leaves: ReactElement[] = [];
    const angles = detail ? [196, 212, 228, 244, 260, 276] : [200, 230, 260];
    angles.forEach((deg, i) => {
      // Rama izquierda (de abajo hacia arriba) y su reflejo a la derecha.
      leaves.push(at(deg, BAND_R, true, detail ? 1.3 : 1.6, <path d={LEAF} fill="#fcd34d" transform="rotate(-35)" />, `l${i}`));
      leaves.push(at(360 - deg, BAND_R, true, detail ? 1.3 : 1.6, <path d={LEAF} fill="#fcd34d" transform="rotate(35)" />, `r${i}`));
    });
    return (
      <g>
        <defs>{linear(g.a, [[0, "#4338ca"], [1, "#1e1b4b"]], 0, 1)}</defs>
        {band(`url(#${g.a})`)}
        {leaves}
        {edges("#c7d2fe", "#1e1b4b")}
        {at(0, BAND_R, false, detail ? 0.95 : 1.3, <path d={STAR} fill="#fcd34d" />, "star")}
      </g>
    );
  },
  inversor: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#34d399"], [1, "#065f46"]], 1, 0)}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#064e3b")}
        {detail &&
          medal(
            "#ecfdf5",
            "#059669",
            <g>
              <rect x="-5.6" y="1" width="2.6" height="4.4" rx="0.6" fill="#6ee7b7" />
              <rect x="-1.3" y="-1.6" width="2.6" height="7" rx="0.6" fill="#10b981" />
              <rect x="3" y="-4.4" width="2.6" height="9.8" rx="0.6" fill="#047857" />
              <path d="M-6 -1.6L-1.8 -5L0.8 -3.2L5.4 -7" fill="none" stroke="#064e3b" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
            </g>,
          )}
      </g>
    );
  },
  guardian: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#475569"], [1, "#0f172a"]])}</defs>
        {band(`url(#${g.a})`)}
        <circle cx="50" cy="50" r={41} fill="none" stroke="#22d3ee" strokeWidth={detail ? 0.9 : 1.6} />
        {detail &&
          Array.from({ length: 8 }, (_, i) => {
            const [x, y] = polar(46.4, i * 45 + 22.5);
            return <circle key={i} cx={x} cy={y} r={1.1} fill="#cbd5e1" />;
          })}
        {edges("#e2e8f0", "#020617")}
        {medal(
          "#0f172a",
          "#22d3ee",
          <g>
            <path d="M0 -6.4L5.2 -4.4V0.4C5.2 3.6 2.8 5.8 0 6.8C-2.8 5.8 -5.2 3.6 -5.2 0.4V-4.4Z" fill="#22d3ee" />
            <path d="M-2.4 0.2L-0.6 2L2.6 -1.6" fill="none" stroke="#0f172a" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
          </g>,
          180,
        )}
      </g>
    );
  },
  planificador: ({ uid, detail }) => {
    const g = ids(uid);
    const n = detail ? 60 : 12;
    return (
      <g>
        <defs>{linear(g.a, [[0, "#818cf8"], [1, "#3730a3"]])}</defs>
        {band(`url(#${g.a})`)}
        {Array.from({ length: n }, (_, i) => {
          const major = detail ? i % 5 === 0 : true;
          const [x0, y0] = polar(major ? 46.6 : 47.6, (i * 360) / n);
          const [x1, y1] = polar(49, (i * 360) / n);
          return (
            <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#ffffff" strokeOpacity={major ? 0.95 : 0.55} strokeWidth={major ? (detail ? 1 : 1.8) : 0.5} strokeLinecap="round" />
          );
        })}
        {edges("#ffffff", "#312e81")}
        {detail &&
          medal(
            "#ffffff",
            "#4338ca",
            <g>
              <circle r="6.2" fill="#ef4444" />
              <circle r="4.2" fill="#ffffff" />
              <circle r="2.2" fill="#ef4444" />
            </g>,
          )}
      </g>
    );
  },
  embajador: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#fda4af"], [0.5, "#fb7185"], [1, "#f97316"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#be123c")}
        {detail &&
          medal(
            "#fff1f2",
            "#f43f5e",
            <g>
              <path d="M-6 -0.6L6 -5.6L2.4 6L0 1.6Z" fill="#f43f5e" />
              <path d="M0 1.6L6 -5.6L-1.2 3.8Z" fill="#be123c" />
            </g>,
          )}
      </g>
    );
  },
  lider: ({ uid, detail }) => {
    const g = ids(uid);
    const stars = detail ? [-44, -22, 0, 22, 44] : [-34, 0, 34];
    return (
      <g>
        <defs>{linear(g.a, [[0, "#38bdf8"], [1, "#1d4ed8"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#1e3a8a")}
        {stars.map((deg, i) =>
          at(deg, BAND_R, true, detail ? (deg === 0 ? 1.15 : 0.9) : 1.35, <path d={STAR} fill="#fde047" stroke="#a16207" strokeWidth={0.5} strokeLinejoin="round" />, `s${i}`),
        )}
      </g>
    );
  },
  leyenda: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>
          {linear(g.a, [[0, "#a855f7"], [0.45, "#ec4899"], [1, "#f59e0b"]])}
          {linear(g.b, [[0, "#fef08a"], [1, "#d97706"]], 0, 1)}
        </defs>
        <circle cx="50" cy="50" r={BAND_R} fill="none" stroke="#f472b6" strokeOpacity={0.35} strokeWidth={BAND_W + 1.6} />
        {band(`url(#${g.a})`, "band", BAND_W - 1)}
        {edges("#fdf4ff", "#581c87")}
        {detail && [
          at(60, 46, false, 0.7, <path d={SPARKLE} fill="#ffffff" />, "sp1"),
          at(300, 46, false, 0.55, <path d={SPARKLE} fill="#fef9c3" />, "sp2"),
          at(160, 45, false, 0.6, <path d={SPARKLE} fill="#ffffff" />, "sp3"),
        ]}
        <g transform={`translate(50 ${detail ? 7.5 : 8}) scale(${detail ? 1.3 : 1.45})`}>
          <path d="M-10 4L-11 -5L-5 -0.6L0 -7.5L5 -0.6L11 -5L10 4Z" fill={`url(#${g.b})`} stroke="#92400e" strokeWidth={0.8} strokeLinejoin="round" />
          {detail && <circle cx="0" cy="1" r="1.5" fill="#db2777" />}
        </g>
      </g>
    );
  },

  /* Eventos */
  navidad: ({ uid, detail }) => {
    const g = ids(uid);
    const [hx, hy] = polar(40.5, 215);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#ef4444"], [1, "#991b1b"]])}</defs>
        {band(`url(#${g.a})`)}
        {/* Rayas de bastón de caramelo. */}
        <circle cx="50" cy="50" r={BAND_R} fill="none" stroke="#ffffff" strokeWidth={BAND_W - 2} strokeDasharray={detail ? "2.4 4.6" : "4 7"} strokeOpacity={0.92} transform="rotate(8 50 50)" />
        {edges("#ffffff", "#7f1d1d")}
        {detail && [snowflake("sn1", 79, 17, 0.95), snowflake("sn2", 88, 33, 0.7), snowflake("sn3", 66, 7.5, 0.6)]}
        <g transform={`translate(${hx} ${hy}) scale(${detail ? 1.45 : 1.6})`}>
          <path d={HOLLY} fill="#15803d" stroke="#14532d" strokeWidth={0.5} transform="translate(-4.6 -1.2) rotate(-30)" />
          <path d={HOLLY} fill="#16a34a" stroke="#14532d" strokeWidth={0.5} transform="translate(4.6 -1.2) rotate(30)" />
          <circle cx="-1.6" cy="1.6" r="2" fill="#dc2626" stroke="#7f1d1d" strokeWidth={0.4} />
          <circle cx="1.8" cy="1.8" r="2" fill="#ef4444" stroke="#7f1d1d" strokeWidth={0.4} />
          <circle cx="0.1" cy="-1.1" r="2" fill="#b91c1c" stroke="#7f1d1d" strokeWidth={0.4} />
        </g>
      </g>
    );
  },
  halloween: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>{linear(g.a, [[0, "#f97316"], [0.55, "#c2410c"], [1, "#6d28d9"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#fed7aa", "#1c1917")}
        {detail && [
          at(-38, BAND_R, true, 1.3, <path d={BAT} fill="#1c1917" />, "b1"),
          at(30, BAND_R + 0.5, true, 1.05, <path d={BAT} fill="#1c1917" />, "b2"),
          at(-6, 47, true, 0.7, <path d={BAT} fill="#1c1917" />, "b3"),
        ]}
        <g transform={`translate(${polar(40.5, 150).join(" ")}) scale(${detail ? 1.4 : 1.6})`}>
          <ellipse cx="-3.4" cy="1" rx="4.2" ry="5.6" fill="#ea580c" />
          <ellipse cx="3.4" cy="1" rx="4.2" ry="5.6" fill="#ea580c" />
          <ellipse cx="0" cy="1" rx="4.6" ry="6" fill="#f97316" />
          <path d="M-0.6 -4.8Q-0.4 -7.2 1.6 -7.8" fill="none" stroke="#166534" strokeWidth={1.4} strokeLinecap="round" />
          {detail && (
            <g fill="#1c1917">
              <path d="M-3.6 -0.6L-1.6 -0.6L-2.6 -2.4Z" />
              <path d="M1.6 -0.6L3.6 -0.6L2.6 -2.4Z" />
              <path d="M-3.4 2.4Q0 5.2 3.4 2.4L2 3L1.2 2.4L0 3.2L-1.2 2.4L-2 3Z" />
            </g>
          )}
        </g>
      </g>
    );
  },
  "san-valentin": ({ uid, detail }) => {
    const g = ids(uid);
    const n = detail ? 10 : 5;
    return (
      <g>
        <defs>{linear(g.a, [[0, "#f9a8d4"], [1, "#e11d48"]])}</defs>
        {band(`url(#${g.a})`)}
        {edges("#ffffff", "#9f1239")}
        {Array.from({ length: n }, (_, i) =>
          at((i * 360) / n + 18, BAND_R + 0.3, false, detail ? 0.85 : 1.15, <path d={HEART} fill={i % 2 ? "#ffffff" : "#be123c"} />, `h${i}`),
        )}
        {detail && medal("#fff1f2", "#e11d48", <path d={HEART} fill="#e11d48" transform="translate(0 0.4) scale(1.35)" />)}
      </g>
    );
  },
  verano: ({ uid, detail }) => {
    const g = ids(uid);
    const rays = detail ? 20 : 12;
    return (
      <g>
        <defs>
          {linear(g.a, [[0, "#fde047"], [1, "#f97316"]])}
          {linear(g.b, [[0, "#22d3ee"], [1, "#0e7490"]], 0, 1)}
        </defs>
        {Array.from({ length: rays }, (_, i) => {
          const deg = (i * 360) / rays;
          const half = 180 / rays - (detail ? 2.5 : 4);
          const [x0, y0] = polar(45, deg - half);
          const [x1, y1] = polar(50, deg);
          const [x2, y2] = polar(45, deg + half);
          return <path key={i} d={`M${x0} ${y0}L${x1} ${y1}L${x2} ${y2}Z`} fill={i % 2 ? "#fb923c" : "#facc15"} />;
        })}
        <circle cx="50" cy="50" r={42.2} fill="none" stroke={`url(#${g.a})`} strokeWidth={6.4} />
        {/* El mar, abajo. */}
        <path d={sector(39.2, 45.4, 125, 235)} fill={`url(#${g.b})`} />
        {detail && <path d={wave(42.4, 0.7, 30)} fill="none" stroke="#ffffff" strokeOpacity={0.55} strokeWidth={0.7} clipPath={`url(#${g.c})`} />}
        {detail && (
          <defs>
            <clipPath id={g.c}>
              <path d={sector(39.2, 45.4, 125, 235)} />
            </clipPath>
          </defs>
        )}
        <circle cx="50" cy="50" r={39.4} fill="none" stroke="#ffffff" strokeWidth={0.9} />
      </g>
    );
  },

  /* Regalos */
  regalo: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>
          {linear(g.a, [[0, "#f87171"], [1, "#b91c1c"]])}
          {linear(g.b, [[0, "#fef08a"], [1, "#eab308"]], 0, 1)}
        </defs>
        {band(`url(#${g.a})`)}
        <path d={sector(39.2, 49.5, 174, 186)} fill={`url(#${g.b})`} />
        <path d={sector(39.2, 49.5, -6, 6)} fill={`url(#${g.b})`} />
        {detail && [
          <path key="l1" d={sector(39.2, 49.5, 84, 92)} fill={`url(#${g.b})`} opacity={0.9} />,
          <path key="l2" d={sector(39.2, 49.5, 268, 276)} fill={`url(#${g.b})`} opacity={0.9} />,
        ]}
        {edges("#ffffff", "#7f1d1d")}
        {/* Lazo arriba. */}
        <g transform={`translate(50 ${detail ? 6.5 : 7}) scale(${detail ? 1.35 : 1.5})`}>
          <path d="M0 0C-3 -5 -10 -6 -10 -1.5C-10 2.6 -4 2.4 0 0Z" fill="#facc15" stroke="#a16207" strokeWidth={0.7} />
          <path d="M0 0C3 -5 10 -6 10 -1.5C10 2.6 4 2.4 0 0Z" fill="#facc15" stroke="#a16207" strokeWidth={0.7} />
          <path d="M-1 0.6L-4.4 6.4M1 0.6L4.4 6.4" stroke="#eab308" strokeWidth={2} strokeLinecap="round" />
          <circle r="2.3" fill="#eab308" stroke="#a16207" strokeWidth={0.7} />
        </g>
      </g>
    );
  },
  fundador: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>
          {linear(g.a, [[0, "#1e3a8a"], [1, "#0b1d3a"]])}
          {linear(g.b, [[0, "#fef3c7"], [0.5, "#fbbf24"], [1, "#b45309"]])}
        </defs>
        {band(`url(#${g.a})`)}
        <circle cx="50" cy="50" r={40} fill="none" stroke="#fbbf24" strokeWidth={detail ? 1 : 1.6} />
        <circle cx="50" cy="50" r={48.6} fill="none" stroke="#fbbf24" strokeWidth={detail ? 1 : 1.6} />
        {detail &&
          Array.from({ length: 11 }, (_, i) => {
            const [x, y] = polar(BAND_R, (i + 1) * 30);
            return <circle key={i} cx={x} cy={y} r={0.9} fill="#fde68a" />;
          })}
        <g transform={`translate(50 6.4) scale(${detail ? 1.25 : 1.45})`}>
          <path d="M-5.6 -2.4L-3 -5.4H3L5.6 -2.4L0 5.6Z" fill={`url(#${g.b})`} stroke="#78350f" strokeWidth={0.6} strokeLinejoin="round" />
          <path d="M-5.6 -2.4H5.6M-3 -5.4L-1.4 -2.4L0 5.6L1.4 -2.4L3 -5.4" fill="none" stroke="#78350f" strokeWidth={0.45} strokeLinejoin="round" />
        </g>
      </g>
    );
  },

  /* Tienda */
  oro: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>
          {linear(g.a, [[0, "#fef3c7"], [0.22, "#f59e0b"], [0.45, "#b45309"], [0.62, "#fde68a"], [0.8, "#d97706"], [1, "#92400e"]])}
          {linear(g.b, [[0, "#ffffff", 0.8], [0.5, "#ffffff", 0], [1, "#ffffff", 0]])}
        </defs>
        {band(`url(#${g.a})`)}
        <path d={sector(40.5, 48.5, 280, 345)} fill={`url(#${g.b})`} />
        {edges("#78350f", "#78350f")}
        {detail && at(45, 46.5, false, 1, <path d={SPARKLE} fill="#ffffff" />, "sp")}
      </g>
    );
  },
  neon: ({ uid, detail }) => {
    const g = ids(uid);
    return (
      <g>
        <defs>
          <filter id={g.f} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={detail ? 1.3 : 1.8} />
          </filter>
        </defs>
        {band("#0b0718")}
        <g filter={`url(#${g.f})`}>
          <circle cx="50" cy="50" r={47} fill="none" stroke="#ff2bd6" strokeWidth={2.6} />
          <circle cx="50" cy="50" r={41.6} fill="none" stroke="#22d3ee" strokeWidth={2.6} />
        </g>
        <circle cx="50" cy="50" r={47} fill="none" stroke="#ffd6f6" strokeWidth={detail ? 0.9 : 1.4} />
        <circle cx="50" cy="50" r={41.6} fill="none" stroke="#cffafe" strokeWidth={detail ? 0.9 : 1.4} />
      </g>
    );
  },
  holograma: ({ uid, detail }) => {
    const g = ids(uid);
    const n = detail ? 36 : 12;
    return (
      <g>
        <defs>{linear(g.a, [[0, "#ffffff", 0.75], [0.35, "#ffffff", 0], [0.7, "#ffffff", 0.35], [1, "#ffffff", 0]])}</defs>
        {Array.from({ length: n }, (_, i) => {
          const step = 360 / n;
          // Medio grado de solape para que no se vean juntas.
          return <path key={i} d={sector(39.2, 49.5, i * step - 0.5, (i + 1) * step + 0.5)} fill={`hsl(${Math.round(i * step)} 90% 66%)`} />;
        })}
        <circle cx="50" cy="50" r={BAND_R} fill="none" stroke={`url(#${g.a})`} strokeWidth={BAND_W} />
        {edges("#ffffff", "#6b7280")}
      </g>
    );
  },
};

/** Marcos con animación suave (se desactiva con "reducir movimiento"). */
export const ANIMATED_FRAMES: ReadonlySet<FrameId> = new Set<FrameId>(["holograma", "neon"]);

/** Dibujo del marco (sin la foto) o null para "Sin marco". */
export function frameArt(id: FrameId, options: FrameArtOptions): ReactElement | null {
  if (id === "ninguno") return null;
  const painter = PAINTERS[id];
  return painter ? painter(options) : PAINTERS.cian(options);
}
