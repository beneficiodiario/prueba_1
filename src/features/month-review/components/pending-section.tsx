import { CalendarClock, CircleCheck, Tag, Users } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import type { I18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { movementsHref } from "../links";
import type { MissingCharge, Pending } from "../pending";
import { shortDate } from "../text";
import { ReviewSection } from "./section";

/** Recurrentes que se nombran uno a uno; el resto se ve en la agenda. */
const MAX_MISSING = 5;

interface PendingSectionProps {
  pending: Pending;
  month: string;
  currency: string;
  categories: Category[];
  i18n: Pick<I18n, "t" | "locale" | "lang">;
}

/** Lo que falta por resolver. Cada fila abre la pantalla donde se hace. */
export function PendingSection({ pending, month, currency, categories, i18n }: PendingSectionProps) {
  const { t, locale, lang } = i18n;
  const { unsorted, missing, splits } = pending;
  const agendaHref = `${routes.agenda}?mes=${month}`;
  const missingText = (charge: MissingCharge) => {
    const day = shortDate(charge.date, locale);
    const planned = charge.income ? t(`Cobro previsto el ${day}, sin confirmar`, `Income expected on ${day}, not confirmed`) : t(`Cargo previsto el ${day}, sin confirmar`, `Charge expected on ${day}, not confirmed`);
    return charge.similarDate
      ? `${planned}. ${t(`Hay un movimiento parecido el ${shortDate(charge.similarDate, locale)}`, `There’s a similar transaction on ${shortDate(charge.similarDate, locale)}`)}`
      : planned;
  };
  const rows = [
    ...unsorted.map(({ kind, categoryId, count }) => {
      const name = categoryName(findCategory(categoryId, categories, kind), lang);
      return (
        <ListRow
          key={kind}
          href={movementsHref({ month, kind, categoryId })}
          leading={<IconTile icon={<Tag />} color="var(--info)" />}
          title={
            kind === "expense"
              ? t(`${count} ${count === 1 ? "gasto" : "gastos"} en «${name}»`, `${count} ${count === 1 ? "expense" : "expenses"} in “${name}”`)
              : t(`${count} ${count === 1 ? "ingreso" : "ingresos"} en «${name}»`, `${count} income ${count === 1 ? "entry" : "entries"} in “${name}”`)
          }
          subtitle={t("Sin una categoría propia", "Without a category of their own")}
          chevron
        />
      );
    }),
    ...missing.slice(0, MAX_MISSING).map((charge) => (
      <ListRow
        key={`${charge.recurringId}-${charge.date}`}
        href={agendaHref}
        leading={<IconTile icon={<CalendarClock />} color="var(--warning)" />}
        title={charge.name}
        subtitle={missingText(charge)}
        trailing={<span className="money text-[15px] font-semibold text-fg">{formatMoney(charge.amountCents, charge.currency, { locale })}</span>}
        chevron
      />
    )),
    ...(missing.length > MAX_MISSING
      ? [
          <ListRow
            key="agenda"
            href={agendaHref}
            title={t(`${missing.length - MAX_MISSING} más sin confirmar`, `${missing.length - MAX_MISSING} more not confirmed`)}
            subtitle={t("Se ven todos en la agenda", "See them all in the calendar")}
            chevron
          />,
        ]
      : []),
    ...(splits
      ? [
          <ListRow
            key="splits"
            href={routes.splits}
            leading={<IconTile icon={<Users />} color="var(--success)" />}
            title={t(`${splits.count} ${splits.count === 1 ? "gasto dividido" : "gastos divididos"} sin saldar`, `${splits.count} split ${splits.count === 1 ? "bill" : "bills"} not settled`)}
            subtitle={
              splits.claims > 0
                ? t(`${splits.claims} ${splits.claims === 1 ? "pago" : "pagos"} por confirmar`, `${splits.claims} ${splits.claims === 1 ? "payment" : "payments"} to confirm`)
                : t("Lo que falta por cobrar", "Still to be collected")
            }
            trailing={<span className="money text-[15px] font-semibold text-fg">{formatMoney(splits.owedCents, currency, { locale })}</span>}
            chevron
          />,
        ]
      : []),
  ];
  return (
    <ReviewSection title={t("Por revisar", "To review")}>
      {rows.length > 0 ? (
        <ListGroup>{rows}</ListGroup>
      ) : (
        <p className="flex items-center gap-2 rounded-card bg-surface-sunken px-4 py-4 text-sm text-fg-muted">
          <CircleCheck aria-hidden className="size-4 shrink-0 text-success-fg" />
          {t("Nada pendiente de este mes.", "Nothing pending for this month.")}
        </p>
      )}
    </ReviewSection>
  );
}
