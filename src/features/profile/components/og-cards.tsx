import "server-only";
import { ImageResponse } from "next/og";
import { OgFrame, loadOgAssets } from "@/components/marketing/og-image";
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

function nameSize(name: string): number {
  if (name.length > 28) return 54;
  if (name.length > 18) return 64;
  return 78;
}

export async function renderProfileOg(p: { displayName: string; handle: string; frameId: FrameId; photo: string | null }) {
  const { images, fonts } = await loadOgAssets();
  return new ImageResponse(
    (
      <OgFrame images={images} footer="Crea tu cuenta gratis">
        <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
          <FramedAvatar frameId={p.frameId} name={p.displayName} photo={p.photo} side={300} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 680 }}>
            <div style={{ display: "flex", fontSize: nameSize(p.displayName), fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
              {p.displayName}
            </div>
            <div style={{ display: "flex", fontSize: 36, fontWeight: 500, color: "#7df3ea" }}>@{p.handle}</div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: "#e0f7fa" }}>en {site.name}</div>
          </div>
        </div>
      </OgFrame>
    ),
    { ...OG_SIZE, fonts },
  );
}

export async function renderInviteOg(referrer: string | null) {
  const { images, fonts } = await loadOgAssets();
  const title = referrer ? `${referrer} te invita a ${site.name}` : `Te invitan a ${site.name}`;
  return new ImageResponse(
    (
      <OgFrame images={images} footer="Únete gratis" hero>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 620 }}>
          <div style={{ display: "flex", fontSize: title.length > 40 ? 50 : title.length > 28 ? 58 : 70, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2 }}>
            {title}
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 500, color: "#e0f7fa" }}>
            Gastos, tickets e inversiones en un solo flujo
          </div>
        </div>
      </OgFrame>
    ),
    { ...OG_SIZE, fonts },
  );
}
