"use client";

import { Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/site";
import type { PlanId } from "../rules";

/** Fila de Ajustes con el plan que se tiene. */
export function PlanSection({ plan, until }: { plan: PlanId; until: string | null }) {
  const { t, locale } = useI18n();
  return (
    <section aria-labelledby="ajustes-plan" className="flex flex-col gap-3">
      <h2 id="ajustes-plan" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Tu plan", "Your plan")}
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Sparkles} size="sm" />}
          title={plan === "investor" ? "Investor" : t("Gratis", "Free")}
          subtitle={until ? t(`Hasta el ${formatDate(until, "medium", locale)}`, `Until ${formatDate(until, "medium", locale)}`) : t("Ver los planes", "See the plans")}
          href={routes.plan}
          chevron
        />
      </ListGroup>
    </section>
  );
}
