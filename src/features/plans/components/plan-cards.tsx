import type { ReactNode } from "react";
import { Check, Megaphone } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { translator, type Lang, type Translate } from "@/lib/i18n";
import { freePlanText, investorPlanText, type PlanText } from "../catalog";

export interface PlanCardsProps {
  lang: Lang;
  /** Los planes están a la venta: Gratis cuenta sus límites. */
  onSale: boolean;
  /** Enseña de verdad lo que lleva Investor. Autónomo sale siempre difuminado. */
  showInvestor: boolean;
  /** Plan de quien mira, si se sabe. */
  current?: "free" | "investor";
  /** Botón de cada tarjeta. */
  actions?: { free?: ReactNode; investor?: ReactNode };
  /** Nivel del título de cada tarjeta, según dónde vayan. */
  heading?: "h2" | "h3";
}

/** Los tres planes. Componente de servidor: lo que aún no se anuncia no sale de él. */
export function PlanCards({ lang, onSale, showInvestor, current, actions, heading = "h3" }: PlanCardsProps) {
  const t = translator(lang);
  return (
    <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-5">
      <OpenPlan t={t} heading={heading} name={t("Gratis", "Free")} text={freePlanText(lang, onSale)} per={t("sin tarjeta", "no card needed")} ads current={current === "free"} highlighted={current !== "investor"} action={actions?.free} />
      {showInvestor ? (
        <OpenPlan t={t} heading={heading} name="Investor" text={investorPlanText(lang)} per={t("al año, IVA incluido", "a year, VAT included")} current={current === "investor"} highlighted={current === "investor"} action={actions?.investor} />
      ) : (
        <VeiledPlan t={t} heading={heading} name="Investor" widths={[78, 92, 64, 84, 70]} />
      )}
      <VeiledPlan t={t} heading={heading} name={t("Autónomo", "Self-employed")} widths={[88, 66, 94, 74, 82]} />
    </div>
  );
}

const cardClasses = "relative flex h-full flex-col rounded-blob border p-6 sm:p-7";

function OpenPlan({
  t,
  heading: Heading,
  name,
  text,
  per,
  ads = false,
  current,
  highlighted,
  action,
}: {
  t: Translate;
  heading: "h2" | "h3";
  name: string;
  text: PlanText;
  per: string;
  ads?: boolean;
  current: boolean;
  highlighted: boolean;
  action?: ReactNode;
}) {
  return (
    <article className={cn(cardClasses, "bg-surface", highlighted ? "border-brand-500/60 shadow-e3" : "border-line shadow-e1")}>
      <div className="flex items-center justify-between gap-3">
        <Heading className="font-display text-xl font-bold tracking-tight text-fg">{name}</Heading>
        {current && <Badge tone="brand">{t("Tu plan", "Your plan")}</Badge>}
      </div>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
        <span className="money text-5xl font-extrabold tracking-[-0.045em] text-fg">{text.price}</span>
        <span className="text-sm text-fg-muted">{per}</span>
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-fg-muted">{text.tagline}</p>
      <ul className="mt-6 flex flex-col gap-3">
        {!ads && <Feature>{t("Sin anuncios", "No ads")}</Feature>}
        {text.features.map((feature) => (
          <Feature key={feature}>{feature}</Feature>
        ))}
        {ads && (
          <Feature icon={<Megaphone aria-hidden className="size-3" strokeWidth={2.5} />} muted>
            {t("Con anuncios", "With ads")}
          </Feature>
        )}
      </ul>
      {action && <div className="mt-auto pt-7">{action}</div>}
    </article>
  );
}

function Feature({ children, icon, muted = false }: { children: ReactNode; icon?: ReactNode; muted?: boolean }) {
  return (
    <li className={cn("flex gap-3 text-[15px] leading-snug", muted ? "text-fg-muted" : "text-fg")}>
      <span className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full", muted ? "bg-surface-sunken text-fg-muted" : "bg-brand-500/14 text-brand-fg")}>
        {icon ?? <Check aria-hidden className="size-3" strokeWidth={3} />}
      </span>
      {children}
    </li>
  );
}

/**
 * Plan que aún no se anuncia: se leen el nombre y «Sin anuncios». Lo difuminado es un señuelo de
 * largo parecido, así que tampoco se descubre nada mirando el código de la página.
 */
function VeiledPlan({ t, heading: Heading, name, widths }: { t: Translate; heading: "h2" | "h3"; name: string; widths: readonly number[] }) {
  return (
    <article className={cn(cardClasses, "border-line bg-surface-2")}>
      <div className="flex items-center justify-between gap-3">
        <Heading className="font-display text-xl font-bold tracking-tight text-fg">{name}</Heading>
        <Badge>{t("Más adelante", "Later on")}</Badge>
      </div>
      <p className="sr-only">{t("Todavía no contamos el precio ni todo lo que incluye.", "We’re not sharing the price or everything it includes yet.")}</p>
      <p aria-hidden data-nosnippet className="mt-4 flex select-none items-baseline gap-2">
        <span className="money text-5xl font-extrabold tracking-[-0.045em] text-fg-muted blur-[14px]">88,88 €</span>
      </p>
      <p aria-hidden data-nosnippet className="mt-3 select-none text-[15px] leading-relaxed text-fg-muted blur-[7px]">
        {t("Lo contaremos aquí muy pronto", "We’ll tell you about it here soon")}
      </p>
      <ul className="mt-6 flex flex-col gap-3">
        <Feature>{t("Sin anuncios", "No ads")}</Feature>
        {widths.map((width, i) => (
          <li key={i} aria-hidden data-nosnippet className="flex select-none items-center gap-3">
            <span className="size-5 shrink-0 rounded-full bg-brand-500/14" />
            <span className="block overflow-hidden whitespace-nowrap text-[15px] leading-snug text-fg-muted blur-[7px]" style={{ width: `${width}%` }}>
              {t("Esta parte todavía la estamos preparando", "We’re still getting this part ready")}
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}
