"use client";

import { useState } from "react";
import { useAllows } from "@/components/host/host";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { Building2, ChevronRight, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney, formatPercent } from "@/lib/money";
import { routes } from "@/lib/site";
import { savePropertyAction } from "../actions";
import { propertyKind, type PropertyView } from "../calc";
import type { PropertiesOverview } from "../service";
import { PropertyTile } from "./bits";
import { PropertySheet } from "./property-sheet";

export interface PropertiesViewProps extends PropertiesOverview {
  baseCurrency: string;
  /** Abre directamente la hoja para añadir uno. */
  openNew: boolean;
}

export function PropertiesView({ views, totals, approximate, baseCurrency, openNew }: PropertiesViewProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const allows = useAllows();
  const [sheet, setSheet] = useState({ open: openNew, key: 0 });
  const show = () => allows(savePropertyAction) && setSheet((s) => ({ open: true, key: s.key + 1 }));
  const money = (cents: number) => formatMoney(cents, baseCurrency, { locale, trimZeros: true });

  return (
    <>
      <PageHeader
        title={t("Inmuebles", "Property")}
        subtitle={t("Lo que valen, lo que debes y lo que ya es tuyo", "What they're worth, what you owe and what's already yours")}
        actions={
          views.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={show}>
              {t("Añadir", "Add")}
            </Button>
          ) : undefined
        }
      />

      {views.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title={t("Sin inmuebles todavía", "No properties yet")}
          description={t(
            "Añade tu casa, un piso alquilado, un local o un garaje. Verás cuánto vale, cuánto te queda por pagar y lo sumarás a tu patrimonio.",
            "Add your home, a rented-out flat, a commercial unit or a garage. You'll see what it's worth, what's left to pay, and it will count towards your net worth.",
          )}
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={show}>
              {t("Añadir el primero", "Add your first")}
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card variant="brand" radius="blob">
            <p className="text-[15px] font-medium text-white/95">{t("Lo que ya es tuyo", "What's already yours")}</p>
            <p className="money mt-1 text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]">{money(totals.equityCents)}</p>
            {totals.debtCents > 0 ? (
              <p className="mt-1 text-[15px] text-white/95">
                {t("Tu parte vale", "Your share is worth")} <span className="money font-semibold">{money(totals.valueCents)}</span> {t("y debes", "and you owe")}{" "}
                <span className="money font-semibold">{money(totals.debtCents)}</span>
              </p>
            ) : null}
            {approximate ? (
              <p className="mt-1 text-[13px] text-white/95">{t("Falta algún tipo de cambio: el total es aproximado.", "An exchange rate is missing, so the total is approximate.")}</p>
            ) : null}
          </Card>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label={t("Tus inmuebles", "Your properties")}>
            {views.map((view) => (
              <li key={view.property.id} className="min-w-0">
                <PropertyCard view={view} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <PropertySheet
        key={sheet.key}
        open={sheet.open}
        onClose={() => {
          setSheet((s) => ({ ...s, open: false }));
          // Sin esto, volver atrás o recargar abriría la hoja otra vez.
          if (openNew) router.replace(routes.properties, { scroll: false });
        }}
        property={null}
        baseCurrency={baseCurrency}
        replaceOnCreate={openNew}
      />
    </>
  );
}

function PropertyCard({ view: { property, ownValueCents, value, debt, debtMissing } }: { view: PropertyView }) {
  const { t, locale, lang } = useI18n();
  const money = (cents: number) => formatMoney(cents, property.currency, { locale, trimZeros: true });
  const shared = property.ownershipPercent < 100;
  const owed = debt?.ownCents ?? 0;
  return (
    <Link href={`${routes.properties}/${encodeURIComponent(property.id)}`} className="block h-full">
      <Card interactive padding="sm" className="flex h-full items-center gap-3">
        <PropertyTile kind={property.kind} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 break-words font-semibold leading-snug text-fg">{property.name}</span>
          <span className="mt-0.5 block text-sm text-fg-muted">
            {propertyKind(property.kind).label[lang]}
            {shared ? ` · ${t("tu", "your")}\u00a0${formatPercent(property.ownershipPercent / 100, { signed: false, digits: property.ownershipPercent % 1 ? 2 : 0, locale })}` : ""}
          </span>
        </span>
        <span className="max-w-[45%] shrink-0 text-right">
          <span className="money block text-lg font-bold text-fg [overflow-wrap:anywhere]">{money(ownValueCents)}</span>
          <span className={cn("block text-sm", debtMissing ? "text-warning-fg" : "text-fg-muted")}>
            {debtMissing
              ? t("Revisa la hipoteca", "Check the mortgage")
              : owed > 0
                ? `${t("Debes", "You owe")} ${money(owed)}`
                : value.estimatedTo
                  ? t("Estimación", "Estimate")
                  : t("Tu valor", "Your value")}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle max-[359px]:hidden" />
      </Card>
    </Link>
  );
}
