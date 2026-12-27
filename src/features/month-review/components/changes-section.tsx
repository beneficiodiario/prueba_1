import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ListGroup, ListRow } from "@/components/ui";
import { CategoryTile } from "@/features/transactions/components/category-tile";
import { shiftMonth } from "@/features/transactions/period";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import type { I18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { CategoryChange, Changes } from "../changes";
import { movementsHref } from "../links";
import { countText, monthName, reasonText } from "../text";
import { QuietNote, ReviewSection } from "./section";

interface ChangeProps {
  month: string;
  currency: string;
  categories: Category[];
  i18n: Pick<I18n, "t" | "locale" | "lang">;
}

function ChangeItem({ change, month, currency, categories, i18n }: ChangeProps & { change: CategoryChange }) {
  const { t, locale, lang } = i18n;
  const previous = shiftMonth(month, -1);
  const names = { month: monthName(month, locale), previous: monthName(previous, locale) };
  const category = findCategory(change.categoryId, categories, "expense");
  const amount = (cents: number) => formatMoney(cents, currency, { locale });
  // Lo que ha bajado se explica con lo que hubo antes: sus gastos están en el mes anterior.
  const source = change.deltaCents > 0 ? month : previous;
  const base = { kind: "expense", categoryId: change.categoryId } as const;
  return (
    <>
      <ListRow
        href={movementsHref({ ...base, month: change.nowCount > 0 ? month : previous })}
        leading={<CategoryTile category={category} />}
        title={categoryName(category, lang)}
        subtitle={t(`${amount(change.nowCents)}, en ${names.previous} ${amount(change.beforeCents)}`, `${amount(change.nowCents)}, ${amount(change.beforeCents)} in ${names.previous}`)}
        trailing={<span className="money text-[15px] font-semibold text-fg">{formatMoney(change.deltaCents, currency, { locale, signed: true })}</span>}
        chevron
      />
      {change.reasons.length > 0 ? (
        <ul className="pb-2 pl-[72px] pr-4">
          {change.reasons.map((reason, i) => (
            <li key={i}>
              <Link
                href={movementsHref({ ...base, month: source, search: reason.search })}
                className="-mx-2 flex min-h-11 items-center gap-2 rounded-btn px-2 py-1.5 text-sm transition-colors hover:bg-surface-sunken"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="font-medium text-fg">{reason.name ?? t("Gasto sin nombre", "Unnamed expense")}</span>
                  <span className="text-fg-muted"> · {reasonText(reason, currency, names, i18n)}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="-mt-1 pb-3 pl-[72px] pr-4 text-sm text-fg-muted">{countText(change, names.previous, i18n)}</p>
      )}
    </>
  );
}

/** Las categorías de gasto que más suben y bajan, con los gastos que lo explican. */
export function ChangesSection({ changes, ...props }: ChangeProps & { changes: Changes }) {
  const { month, i18n } = props;
  const { t, locale } = i18n;
  const previous = monthName(shiftMonth(month, -1), locale);
  const groups = [
    { label: t("Más gasto", "More spent"), list: changes.up },
    { label: t("Menos gasto", "Less spent"), list: changes.down },
  ].filter(({ list }) => list.length > 0);
  return (
    <ReviewSection title={t("Qué ha cambiado", "What changed")} description={t(`Gastos por categoría, frente a ${previous}`, `Expenses by category, compared with ${previous}`)}>
      {groups.length === 0 ? (
        <QuietNote>{t("Ninguna categoría cambia lo bastante como para destacarla.", "No category changed enough to stand out.")}</QuietNote>
      ) : (
        groups.map(({ label, list }) => (
          <ListGroup key={label} label={label}>
            {list.map((change) => (
              <ChangeItem key={change.categoryId} change={change} {...props} />
            ))}
          </ListGroup>
        ))
      )}
    </ReviewSection>
  );
}
