"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Info, TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { ReferralLink } from "@/components/marketing/referral-link";
import { buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Translate } from "@/lib/i18n";
import { routes } from "@/lib/site";

/** Lo que se espera tras la última tecla antes de leer el resultado en voz alta. */
const ANNOUNCE_DELAY_MS = 900;

/** Resumen del resultado para lectores de pantalla. No lee el ejemplo con el que se abre la página. */
export function Announcer({ text }: { text: string }) {
  const [initial] = useState(text);
  const [said, setSaid] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSaid((before) => (before || text !== initial ? text : before)), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(id);
  }, [text, initial]);
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  );
}

/** Aviso junto a un resultado. Sin `role`: de leerlo se encarga `Announcer`. */
export function Callout({ tone = "warning", children }: { tone?: "warning" | "neutral"; children: ReactNode }) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <p
      className={cn(
        "flex gap-2.5 rounded-field border px-3.5 py-3 text-sm leading-relaxed text-fg",
        tone === "warning" ? "border-warning/40 bg-warning/10" : "border-line bg-surface-sunken",
      )}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone === "warning" ? "text-warning-fg" : "text-fg-subtle")} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Lo que se ve mientras faltan datos. */
export function Waiting({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-dashed border-line-strong px-5 py-8 text-center text-[15px] text-fg-muted">{children}</p>;
}

/** Después del resultado: qué hace la app con esto mismo. */
export function AppNote({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="mt-6 flex flex-col items-start gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-prose text-[15px] leading-relaxed text-fg-muted">{children}</p>
      <ReferralLink href={routes.register} className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "shrink-0")}>
        {t("Crear cuenta gratis", "Create a free account")}
      </ReferralLink>
    </div>
  );
}

/** 50 → "4 años y 2 meses". */
export function duration(months: number, t: Translate): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years > 0 && t(`${years} ${years === 1 ? "año" : "años"}`, `${years} ${years === 1 ? "year" : "years"}`),
    (rest > 0 || years === 0) && t(`${rest} ${rest === 1 ? "mes" : "meses"}`, `${rest} ${rest === 1 ? "month" : "months"}`),
  ];
  return parts.filter(Boolean).join(t(" y ", " and "));
}
