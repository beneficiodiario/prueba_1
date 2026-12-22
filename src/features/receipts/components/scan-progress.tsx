"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { ProgressBar } from "@/components/ui";
import type { Lang } from "@/lib/i18n";
import type { ScanStage } from "../ocr-engine";

const STAGE_TEXT: Record<ScanStage | "ai", Record<Lang, string>> = {
  prepare: { es: "Preparando imagen", en: "Preparing the image" },
  load: { es: "Preparando el lector (la primera vez puede tardar)", en: "Getting the reader ready (this can take a while the first time)" },
  read: { es: "Leyendo el ticket", en: "Reading the receipt" },
  reread: { es: "Repasando con más detalle", en: "Taking a closer look" },
  interpret: { es: "Interpretando", en: "Making sense of it" },
  ai: { es: "Mejorando la lectura con IA", en: "Improving the reading with AI" },
};

interface ScanProgressProps {
  previewUrl: string | null;
  stage: ScanStage | "ai";
  percent: number;
}

/** La foto con una línea de escaneo animada, el porcentaje y la fase actual. */
export function ScanProgress({ previewUrl, stage, percent }: ScanProgressProps) {
  const { t, lang } = useI18n();
  const reduced = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const [travel, setTravel] = useState(320);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const update = () => setTravel(Math.max(80, el.clientHeight - 8));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rounded = Math.round(Math.max(0, Math.min(100, percent)));

  return (
    <section aria-label={t("Leyendo el ticket", "Reading the receipt")} className="flex flex-col items-center gap-5">
      <motion.div
        ref={frameRef}
        initial={reduced ? false : { scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="relative h-[min(58vh,460px)] w-full max-w-sm overflow-hidden rounded-blob bg-surface-sunken shadow-e3"
      >
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- URL blob: local, sin optimizar.
          <img src={previewUrl} alt={t("Foto del ticket", "Receipt photo")} className="size-full object-contain" />
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-brand-500/5 via-transparent to-brand-500/10" />
        {!reduced && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-3 top-1 h-[3px] animate-scan rounded-pill bg-brand-500 shadow-[0_0_24px_6px_rgb(0_180_216/0.5)]"
            style={{ ["--scan-travel" as string]: `${travel}px` }}
          />
        )}
      </motion.div>

      <div className="w-full max-w-sm" aria-live="polite" aria-atomic="true">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-medium text-fg">{STAGE_TEXT[stage][lang]}…</p>
          <p className="money text-lg font-bold tabular text-brand-fg">{t(`${rounded} %`, `${rounded}%`)}</p>
        </div>
        <ProgressBar value={rounded / 100} ariaLabel={t("Progreso de la lectura", "Reading progress")} />
      </div>
    </section>
  );
}
