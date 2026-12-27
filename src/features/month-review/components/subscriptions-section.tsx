import type { ReactNode } from "react";
import { CalendarX2, CopyPlus, Sparkles, TrendingUp } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { monthKey, type ISODate } from "@/lib/dates";
import { movementsHref } from "../links";
import { hasSubscriptionChanges, type SubscriptionChanges } from "../subscriptions";
import { shortDate, type Texts } from "../text";
import { QuietNote, ReviewSection } from "./section";

interface Row {
  title: string;
  subtitle: string;
  trailing: string;
  /** Aclaración de la cifra. */
  caption?: string;
  href: string;
}

function Group({ label, icon, color, rows }: { label: string; icon: ReactNode; color: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <ListGroup label={label}>
      {rows.map((row, i) => (
        <ListRow
          key={i}
          href={row.href}
          leading={<IconTile icon={icon} color={color} />}
          title={row.title}
          subtitle={row.subtitle}
          trailing={
            <>
              <span className="money block text-[15px] font-semibold text-fg">{row.trailing}</span>
              {row.caption && <span className="block text-xs text-fg-muted">{row.caption}</span>}
            </>
          }
          chevron
        />
      ))}
    </ListGroup>
  );
}

/** Lo que ha pasado en el mes con las suscripciones y las cuotas fijas. */
export function SubscriptionsSection({ subscriptions, month, hasHistory, i18n }: { subscriptions: SubscriptionChanges; month: string; hasHistory: boolean; i18n: Texts }) {
  const { t, locale } = i18n;
  const { rises, added, stopped, twice } = subscriptions;
  const amount = (cents: number, currency: string, signed = false) => formatMoney(cents, currency, { locale, signed });
  const day = (date: ISODate) => shortDate(date, locale);
  // Un cargo del mes se ve en su mes; lo que ya no llega o viene del mes anterior, en todo el historial.
  const href = (search: string | null, ...dates: ISODate[]) =>
    movementsHref({ kind: "expense", search, month: dates.length > 0 && dates.every((date) => monthKey(date) === month) ? month : search ? undefined : month });
  return (
    <ReviewSection title={t("Suscripciones y cuotas fijas", "Subscriptions and fixed fees")}>
      {hasSubscriptionChanges(subscriptions) ? (
        <>
          <Group
            label={t("Han subido de precio", "Price went up")}
            icon={<TrendingUp />}
            color="var(--warning)"
            rows={rises.map((r) => ({
              title: r.name,
              subtitle: t(`Antes ${amount(r.beforeCents, r.currency)}, ahora ${amount(r.nowCents, r.currency)}`, `Was ${amount(r.beforeCents, r.currency)}, now ${amount(r.nowCents, r.currency)}`),
              trailing: amount(r.yearlyCents, r.currency, true),
              caption: t("al año", "a year"),
              href: href(r.search),
            }))}
          />
          <Group
            label={t("Nuevas", "New")}
            icon={<Sparkles />}
            color="var(--info)"
            rows={added.map((r) => ({ title: r.name, subtitle: t(`Primer cargo el ${day(r.date)}`, `First charge on ${day(r.date)}`), trailing: amount(r.amountCents, r.currency), href: href(r.search, r.date) }))}
          />
          <Group
            label={t("Han dejado de cobrarse", "No longer charged")}
            icon={<CalendarX2 />}
            color="var(--fg-muted)"
            rows={stopped.map((r) => ({
              title: r.name,
              subtitle: t(`Tocaba hacia el ${day(r.expectedDate)}. El último cargo es del ${day(r.lastDate)}`, `Expected around ${day(r.expectedDate)}. The last charge was on ${day(r.lastDate)}`),
              trailing: amount(r.amountCents, r.currency),
              href: href(r.search),
            }))}
          />
          <Group
            label={t("Cobradas dos veces", "Charged twice")}
            icon={<CopyPlus />}
            color="var(--warning)"
            rows={twice.map((r) => {
              const [first, second] = r.dates;
              const when = first === second ? t(`Dos cargos iguales el ${day(first)}`, `Two identical charges on ${day(first)}`) : t(`El ${day(first)} y el ${day(second)}`, `On ${day(first)} and ${day(second)}`);
              return {
                title: r.name,
                subtitle: r.bookedTwice ? `${when}. ${t("Puede ser el mismo cargo apuntado dos veces", "It may be the same charge recorded twice")}` : when,
                trailing: amount(r.amountCents, r.currency),
                caption: t("cada una", "each"),
                href: href(r.search, first, second),
              };
            })}
          />
        </>
      ) : (
        <QuietNote>
          {hasHistory
            ? t("Ninguna ha subido, se ha repetido ni ha dejado de llegar, y no hay nuevas.", "None went up, repeated or stopped, and there are no new ones.")
            : t("Para saber cuáles cambian hace falta tener apuntado al menos un mes anterior.", "Telling which ones change takes at least one earlier month of entries.")}
        </QuietNote>
      )}
    </ReviewSection>
  );
}
