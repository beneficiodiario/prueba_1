import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { site } from "@/lib/site";
import type { FrameId } from "../catalog";
import { initialsOf } from "../ui-logic";
import { PHOTO_INSET, frameArt } from "./frame-art";

/**
 * Imágenes para compartir (1200×630) del perfil público y de la invitación. Solo datos públicos:
 * nombre, dirección, foto y marco. Fuentes y logo propios, sin peticiones externas.
 */
export const OG_SIZE = { width: 1200, height: 630 } as const;

/**
 * Caché de las imágenes para compartir del perfil y de la invitación: el navegador no la guarda,
 * pero la CDN sí durante 60 s, así las peticiones repetidas de los rastreadores de redes sociales
 * no llegan al servidor (ni a Redis). Un perfil que pasa a privado deja de enseñarse en ellas en
 * unos 2 minutos como mucho (60 s aquí + 45 s de la caché en memoria del servidor).
 */
export const SHARE_IMAGE_CACHE_CONTROL = "public, max-age=0, s-maxage=60";

/** Pone `SHARE_IMAGE_CACHE_CONTROL` a una imagen ya generada. */
export function withShareImageCache<R extends Response>(response: R): R {
  response.headers.set("Cache-Control", SHARE_IMAGE_CACHE_CONTROL);
  return response;
}

const FONT_DIR = ["node_modules", "@fontsource", "outfit", "files"];

async function outfit(weight: 500 | 800) {
  const data = await readFile(path.join(process.cwd(), ...FONT_DIR, `outfit-latin-${weight}-normal.woff`));
  return { name: "Outfit", data, weight, style: "normal" as const };
}

async function brandAssets() {
  const [logo, regular, heavy] = await Promise.all([
    readFile(path.join(process.cwd(), "public", "brand", "logo-bd.png")),
    outfit(500),
    outfit(800),
  ]);
  return { logoSrc: `data:image/png;base64,${logo.toString("base64")}`, fonts: [regular, heavy] };
}

/** WebP → PNG (el render de imágenes para compartir no garantiza WebP). null si no se puede. */
export async function photoDataUri(bytes: Buffer | null): Promise<string | null> {
  if (!bytes) return null;
  try {
    const sharp = (await import("sharp")).default;
    const png = await sharp(bytes).resize(320, 320, { fit: "cover" }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

function FramedAvatar({ frameId, name, photo, side }: { frameId: FrameId; name: string; photo: string | null; side: number }) {
  const art = frameArt(frameId, { uid: "og", detail: true });
  const inset = art ? Math.round(side * PHOTO_INSET) : 0;
  const inner = side - inset * 2;
  return (
    <div style={{ display: "flex", position: "relative", width: side, height: side }}>
      <div
        style={{
          display: "flex",
          position: "absolute",
          left: inset,
          top: inset,
          width: inner,
          height: inner,
          borderRadius: inner,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundImage: "linear-gradient(135deg, #00b4d8 0%, #0077b6 100%)",
          color: "#ffffff",
          fontSize: Math.round(inner * 0.4),
          fontWeight: 800,
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse
          <img src={photo} width={inner} height={inner} alt="" style={{ objectFit: "cover" }} />
        ) : (
          <span>{initialsOf(name)}</span>
        )}
      </div>
      {art && (
        <svg
          width={side}
          height={side}
          viewBox="0 0 100 100"
          style={{ position: "absolute", left: 0, top: 0 }}
          xmlns="http://www.w3.org/2000/svg"
        >
          {art}
        </svg>
      )}
    </div>
  );
}

function Shell({ logoSrc, children, footer }: { logoSrc: string; children: ReactNode; footer: string }) {
  const [first, second] = site.nameParts;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 72px",
        color: "#0f172a",
        fontFamily: "Outfit",
        backgroundColor: "#ffffff",
        backgroundImage: "linear-gradient(135deg, #ffffff 0%, #ffffff 40%, #ecfeff 100%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- dentro de ImageResponse */}
        <img src={logoSrc} width={82} height={60} alt="" />
        <div style={{ display: "flex", fontSize: 46, fontWeight: 800, letterSpacing: -1.5 }}>
          <span>{first}</span>
          <span style={{ color: "#0077b6" }}>{second}</span>
        </div>
      </div>
      {children}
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
          {footer}
        </div>
        <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: "#475569" }}>Una app de BeneficioDiario</div>
      </div>
    </div>
  );
}

function nameSize(name: string): number {
  if (name.length > 28) return 54;
  if (name.length > 18) return 64;
  return 78;
}

export async function renderProfileOg(p: { displayName: string; handle: string; frameId: FrameId; photo: string | null }) {
  const { logoSrc, fonts } = await brandAssets();
  return new ImageResponse(
    (
      <Shell logoSrc={logoSrc} footer="Crea tu cuenta gratis">
        <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
          <FramedAvatar frameId={p.frameId} name={p.displayName} photo={p.photo} side={300} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 680 }}>
            <div style={{ display: "flex", fontSize: nameSize(p.displayName), fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
              {p.displayName}
            </div>
            <div style={{ display: "flex", fontSize: 36, fontWeight: 500, color: "#0077b6" }}>@{p.handle}</div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: "#475569" }}>en {site.name}</div>
          </div>
        </div>
      </Shell>
    ),
    { ...OG_SIZE, fonts },
  );
}

export async function renderInviteOg(referrer: string | null) {
  const { logoSrc, fonts } = await brandAssets();
  const title = referrer ? `${referrer} te invita a ${site.name}` : `Te invitan a ${site.name}`;
  return new ImageResponse(
    (
      <Shell logoSrc={logoSrc} footer="Únete gratis">
        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 1040 }}>
          <div style={{ display: "flex", fontSize: title.length > 40 ? 64 : 76, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2.5 }}>
            {title}
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 500, color: "#475569" }}>
            Gastos, tickets e inversiones en un solo flujo
          </div>
        </div>
      </Shell>
    ),
    { ...OG_SIZE, fonts },
  );
}
