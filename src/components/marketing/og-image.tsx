import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const ogSize = { width: 1200, height: 630 } as const;
export const ogAlt = `${site.name}: ${site.tagline}`;

/** Ola decorativa (dos capas) para la parte inferior de la imagen. */
function wave(base: number, amp: number): string {
  let d = `M0 ${base}`;
  for (let x = 0; x < 1200; x += 300) d += ` Q ${x + 75} ${base - amp} ${x + 150} ${base} T ${x + 300} ${base}`;
  return `${d} V 630 H 0 Z`;
}

/** Imagen para compartir en redes (1200×630), sin fuentes ni dependencias externas. */
export function renderOgImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          position: "relative",
          color: "#ffffff",
          backgroundColor: "#063049",
          backgroundImage: "linear-gradient(135deg, #22d3ee 0%, #00b4d8 35%, #0077b6 75%, #084c72 100%)",
        }}
      >
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", left: 0, top: 0 }}>
          <path d={wave(470, 46)} fill="#ffffff" fillOpacity="0.10" />
          <path d={wave(530, 32)} fill="#ffffff" fillOpacity="0.12" />
        </svg>

        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <svg width="96" height="96" viewBox="0 0 40 40">
            <path
              d="M20 1.5c7.4 0 12.6 1.3 15.4 4.1S39.5 12.6 39.5 20s-1.3 11.6-4.1 14.4S27.4 38.5 20 38.5 7.4 37.2 4.6 34.4.5 27.4.5 20 1.8 8.4 4.6 5.6 12.6 1.5 20 1.5Z"
              fill="#ffffff"
              fillOpacity="0.18"
            />
            <path d="M9.5 16.2c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            <path
              d="M9.5 24.4c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0"
              stroke="#ffffff"
              strokeOpacity="0.7"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 800, letterSpacing: -2 }}>{site.name}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 940 }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.02, letterSpacing: -3 }}>
            {site.tagline}
          </div>
          <div style={{ display: "flex", fontSize: 32, opacity: 0.88 }}>
            Escanea tickets · Inversiones a precio de hoy · Wallets en solo lectura
          </div>
        </div>

        <div style={{ display: "flex", gap: 14 }}>
          {["Gratis", "Sin anuncios", "Sin rastreadores"].map((t) => (
            <div
              key={t}
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.16)",
                border: "1px solid rgba(255,255,255,0.3)",
                fontSize: 26,
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    ogSize,
  );
}
