"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/components/i18n/provider";
import { ADSENSE_CLIENT } from "@/lib/ads";

declare global {
  interface Window {
    adsbygoogle?: object[];
  }
}

const SCRIPT_URL = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;

/**
 * Bloque de anuncios de una guía. El script se carga después de hidratar: si Google tocara el
 * bloque antes, React lo daría por roto. Sin anuncio que mostrar, el hueco desaparece (globals.css).
 * El rótulo no es libre: AdSense solo admite «Anuncios» o «Enlaces patrocinados».
 */
export function GuideUnit({ slot, nonce }: { slot: string; nonce: string }) {
  const { t } = useI18n();
  const requested = useRef(false);
  const unit = useRef<HTMLModElement>(null);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = SCRIPT_URL;
    script.crossOrigin = "anonymous";
    script.nonce = nonce;
    // Con un bloqueador el script no llega: se marca igual que un bloque sin anuncio.
    script.onerror = () => unit.current?.setAttribute("data-ad-status", "unfilled");
    document.head.append(script);
    (window.adsbygoogle ??= []).push({});
  }, [nonce]);

  return (
    <aside aria-label={t("Anuncios", "Advertisements")} className="guide-unit mt-12 border-y border-line py-5">
      <p className="mb-3 text-xs text-fg-subtle">{t("Anuncios", "Advertisements")}</p>
      <ins
        ref={unit}
        className="adsbygoogle"
        style={{ display: "block", minHeight: 280 }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
        suppressHydrationWarning
      />
    </aside>
  );
}
