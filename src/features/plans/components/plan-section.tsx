"use client";

import { Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/site";
import type { PlanId } from "../rules";

export interface PlanSectionProps {
  plan: PlanId;
  until: string | null;
  /** Hay planes a la venta: se puede cambiar, no solo mirar. */
  onSale: boolean;
  /** Dónde se pinta: cada pantalla titula a su manera, y desde «Planes» se vuelve a ella. */
  from: "ajustes" | "perfil";
}

/** El plan que se tiene, con acceso a «Planes», que es donde se compra. */
export function PlanSection({ plan, until, onSale, from }: PlanSectionProps) {
  const { t, locale } = useI18n();
  const ends = until ? t(`Hasta el ${formatDate(until, "medium", locale)}`, `Until ${formatDate(until, "medium", locale)}`) : null;
  return (
    <section aria-labelledby="tu-plan" className="flex flex-col gap-3">
      <h2 id="tu-plan" className={from === "perfil" ? "px-1 font-display text-lg font-bold tracking-tight text-fg" : "px-1 text-sm font-semibold text-fg-muted"}>
        {t("Tu plan", "Your plan")}
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Sparkles} size="sm" />}
          title={plan === "investor" ? "Investor" : t("Gratis", "Free")}
          subtitle={ends ?? (onSale ? t("Compara los planes y elige el tuyo", "Compare plans and choose yours") : t("Ver los planes", "See the plans"))}
          href={from === "perfil" ? `${routes.plan}?desde=perfil` : routes.plan}
          chevron
        />
      </ListGroup>
    </section>
  );
}
