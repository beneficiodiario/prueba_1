import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import type { Lang } from "@/lib/i18n";
import { site } from "@/lib/site";

export const ogSize = { width: 1200, height: 630 } as const;
export const ogAlt = `${site.name}, una app de BeneficioDiario: ${site.tagline}`;

const FONT_DIR = ["node_modules", "@fontsource", "outfit", "files"];

async function outfit(weight: 500 | 800) {
  const data = await readFile(path.join(process.cwd(), ...FONT_DIR, `outfit-latin-${weight}-normal.woff`));
  return { name: "Outfit", data, weight, style: "normal" as const };
}

async function brandImage(file: string, type: "png" | "jpeg") {
  const data = await readFile(path.join(process.cwd(), "public", "brand", file));
  return `data:image/${type};base64,${data.toString("base64")}`;
}

/** Fuentes y piezas del logo para las imágenes de compartir: ficheros propios, sin peticiones externas. */
export async function loadOgAssets() {
  const [background, mark, wordmark, regular, heavy] = await Promise.all([
    brandImage("og-background.jpg", "jpeg"),
    brandImage("og-mark.png", "png"),
    brandImage("og-wordmark.png", "png"),
    outfit(500),
    outfit(800),
  ]);
  return { images: { background, mark, wordmark }, fonts: [regular, heavy] };
}

type OgImages = Awaited<ReturnType<typeof loadOgAssets>>["images"];

/**
 * Marco común de las imágenes para compartir: fondo de marca, nombre arriba, contenido y pie.
 * `hero` enseña el símbolo en grande a la derecha; sin él, va pequeño junto al nombre.
 */
export function OgFrame({
  images,
  footer,
  hero = false,
  lang = "es",
  children,
}: {
  images: OgImages;
  footer: string;
  hero?: boolean;
  lang?: Lang;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "60px 72px",
        color: "#ffffff",
        fontFamily: "Outfit",
        backgroundColor: "#00529f",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse */}
      <img src={images.background} width={1200} height={630} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
      {hero && (
        // eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse
        <img src={images.mark} width={430} height={283} alt="" style={{ position: "absolute", right: 64, top: 165 }} />
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 22, height: 64 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse */}
        {!hero && <img src={images.mark} width={97} height={64} alt="" />}
        {/* eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse */}
        <img src={images.wordmark} width={300} height={42} alt="" />
      </div>
      {children}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          style={{
            display: "flex",
            padding: "14px 30px",
            borderRadius: 999,
            color: "#012a6c",
            backgroundColor: "#ffffff",
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          {footer}
        </div>
        <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: "#e0f7fa" }}>{lang === "en" ? "An app by BeneficioDiario" : "Una app de BeneficioDiario"}</div>
      </div>
    </div>
  );
}

/** Imagen para compartir la app en redes (1200×630). */
export async function renderOgImage(): Promise<ImageResponse> {
  const { images, fonts } = await loadOgAssets();
  return new ImageResponse(
    (
      <OgFrame images={images} footer="Gratis y sin rastreadores" hero>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 600 }}>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2 }}>
            {site.tagline}
          </div>
          <div style={{ display: "flex", fontSize: 29, fontWeight: 500, lineHeight: 1.3, color: "#e0f7fa" }}>
            Tickets, inversiones a precio de hoy y wallets en solo lectura
          </div>
        </div>
      </OgFrame>
    ),
    { ...ogSize, fonts },
  );
}
