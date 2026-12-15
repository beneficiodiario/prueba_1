"use client";

import { useId, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { findFrame, frameName, type FrameId } from "../catalog";
import { initialsOf } from "../ui-logic";
import { ANIMATED_FRAMES, PHOTO_INSET, frameArt } from "./frame-art";

export interface AvatarFrameProps {
  frameId: FrameId;
  /** Lado en px (32 en la cabecera, 160 en el perfil). */
  size: number;
  /** Nombre para las iniciales y el texto alternativo. */
  name: string;
  src?: string | null;
  /** Oculta el avatar a lectores de pantalla (cuando el nombre ya está escrito al lado). */
  decorative?: boolean;
  /** Texto alternativo propio; por defecto "Foto de <nombre>, marco <marco>". */
  label?: string;
  className?: string;
}

/** Bajo este tamaño el marco se dibuja simplificado (piezas más gruesas, sin medallones). */
const DETAIL_FROM = 56;

const ANIMATION_CSS = `@media (prefers-reduced-motion: no-preference){.pf-spin{animation:pf-spin 14s linear infinite;transform-box:view-box;transform-origin:50px 50px}.pf-pulse{animation:pf-pulse 2.8s ease-in-out infinite}}@keyframes pf-spin{to{transform:rotate(360deg)}}@keyframes pf-pulse{50%{opacity:.72}}`;

/** Foto (o iniciales) circular con su marco SVG alrededor. Nítido de 32 a 200 px. */
export function AvatarFrame({ frameId, size, name, src, decorative = false, label, className }: AvatarFrameProps) {
  const { t, lang } = useI18n();
  const rawId = useId();
  const uid = `pf${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const art = frameArt(frameId, { uid, detail: size >= DETAIL_FROM });
  const inset = art ? `${PHOTO_INSET * 100}%` : "0%";
  const frame = findFrame(frameId);
  const alt =
    label ??
    (art && frame
      ? t(`Foto de ${name}, marco ${frame.name}`, `Photo of ${name}, ${frameName(frame, lang)} frame`)
      : t(`Foto de ${name}`, `Photo of ${name}`));
  const photoSide = art ? size * (1 - 2 * PHOTO_INSET) : size;
  const animated = ANIMATED_FRAMES.has(frameId);

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative || undefined}
      data-frame={frameId}
      className={cn("relative inline-block shrink-0 select-none", className)}
      style={{ width: size, height: size }}
    >
      <span
        aria-hidden
        className="absolute overflow-hidden rounded-full bg-brand-gradient font-display font-bold leading-none tracking-tight text-white"
        style={{ inset }}
      >
        {showImage && src ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto propia servida por la API, sin optimizador
          <img
            src={src}
            alt=""
            width={Math.round(photoSide)}
            height={Math.round(photoSide)}
            className="size-full object-cover"
            draggable={false}
            onError={() => setFailedSrc(src)}
            ref={(img) => {
              if (img && img.complete && img.naturalWidth === 0) setFailedSrc(src);
            }}
          />
        ) : (
          <span className="grid size-full place-items-center" style={{ fontSize: Math.max(10, Math.round(photoSide * 0.4)) }}>
            {initialsOf(name)}
          </span>
        )}
      </span>
      {art && (
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          width={size}
          height={size}
          className="pointer-events-none absolute inset-0 overflow-visible"
          focusable="false"
        >
          {animated && <style>{ANIMATION_CSS}</style>}
          <g className={animated ? (frameId === "holograma" ? "pf-spin" : "pf-pulse") : undefined}>{art}</g>
        </svg>
      )}
    </span>
  );
}
