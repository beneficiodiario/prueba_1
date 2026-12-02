import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const ogSize = { width: 1200, height: 630 } as const;
export const ogAlt = `${site.name}, una app de BeneficioDiario: ${site.tagline}`;

const FONT_DIR = ["node_modules", "@fontsource", "outfit", "files"];

async function outfit(weight: 500 | 800) {
  const data = await readFile(path.join(process.cwd(), ...FONT_DIR, `outfit-latin-${weight}-normal.woff`));
  return { name: "Outfit", data, weight, style: "normal" as const };
}

/**
 * Imagen para compartir en redes (1200×630): logo de BeneficioDiario, nombre en dos tonos y
 * la tipografía Outfit de la marca. Se genera con ficheros propios, sin peticiones externas.
 */
export async function renderOgImage(): Promise<ImageResponse> {
  const [logo, regular, heavy] = await Promise.all([
    readFile(path.join(process.cwd(), "public", "brand", "logo-bd.png")),
    outfit(500),
    outfit(800),
  ]);
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  const [first, second] = site.nameParts;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 80px",
          color: "#0f172a",
          fontFamily: "Outfit",
          backgroundColor: "#ffffff",
          backgroundImage: "linear-gradient(135deg, #ffffff 0%, #ffffff 45%, #ecfeff 100%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse */}
          <img src={logoSrc} width={118} height={86} alt="" />
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, letterSpacing: -2 }}>
            <span>{first}</span>
            <span style={{ color: "#0077b6" }}>{second}</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 1000 }}>
          <div style={{ display: "flex", fontSize: 78, fontWeight: 800, lineHeight: 1.04, letterSpacing: -3 }}>
            {site.tagline}
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 500, color: "#475569" }}>
            Escanea tickets · Inversiones a precio de hoy · Wallets en solo lectura
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              padding: "14px 30px",
              borderRadius: 999,
              color: "#ffffff",
              fontSize: 28,
              fontWeight: 800,
              backgroundImage: "linear-gradient(135deg, #0077b6 0%, #005f92 100%)",
            }}
          >
            Gratis y sin publicidad
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 500, color: "#475569" }}>
            Una app de BeneficioDiario
          </div>
        </div>
      </div>
    ),
    { ...ogSize, fonts: [regular, heavy] },
  );
}
