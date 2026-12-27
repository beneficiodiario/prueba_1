import Link from "next/link";
import { CalendarCheck2 } from "lucide-react";
import { Card, EmptyState, PageHeader, buttonClasses } from "@/components/ui";
import type { I18n } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { movementsHref } from "../links";
import type { MonthReview } from "../service";
import { monthName } from "../text";
import { ChangesSection } from "./changes-section";
import { PendingSection } from "./pending-section";
import { GoalsSection, WealthSection } from "./progress-section";
import { ReviewFrame } from "./review-frame";
import { SubscriptionsSection } from "./subscriptions-section";
import { TotalsCard } from "./totals-card";

/** Cierre del mes. Se pinta entero en el servidor; en el dispositivo solo cambia de mes. */
export function MonthReviewView({ review, i18n }: { review: MonthReview; i18n: Pick<I18n, "t" | "locale" | "lang"> }) {
  const { t, locale } = i18n;
  const { month, currency, categories, pending } = review;
  const empty = review.totals.count === 0;
  const name = monthName(month, locale);
  const hasPending = pending.unsorted.length > 0 || pending.missing.length > 0 || pending.splits !== null;
  return (
    <>
      <PageHeader
        back={{ href: movementsHref({ month }), label: t("Movimientos", "Transactions") }}
        title={t("Cierre del mes", "Month review")}
        subtitle={t("Qué ha cambiado y qué conviene mirar", "What changed and what’s worth a look")}
      />
      <ReviewFrame month={month} min={review.min} max={review.max} open={review.open}>
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-8">
            {empty ? (
              <Card padding="none">
                <EmptyState
                  icon={<CalendarCheck2 />}
                  title={t(`Nada apuntado en ${name}`, `Nothing recorded in ${name}`)}
                  description={
                    review.firstDate
                      ? t("Elige otro mes o añade lo que falte y aquí saldrá el repaso.", "Choose another month, or add what’s missing and the review will appear here.")
                      : t("Cuando tengas un mes con movimientos, aquí verás qué ha cambiado y qué conviene mirar.", "Once you have a month of transactions, you’ll see what changed and what’s worth a look here.")
                  }
                  action={
                    <Link href={`${routes.transactions}?nuevo=gasto`} className={buttonClasses({ size: "sm" })}>
                      {t("Añadir un movimiento", "Add a transaction")}
                    </Link>
                  }
                />
              </Card>
            ) : (
              <>
                <TotalsCard review={review} i18n={i18n} />
                {review.changes && <ChangesSection changes={review.changes} month={month} currency={currency} categories={categories} i18n={i18n} />}
                <SubscriptionsSection subscriptions={review.subscriptions} month={month} hasHistory={review.month > review.min} i18n={i18n} />
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            {(!empty || hasPending) && <PendingSection pending={pending} month={month} currency={currency} categories={categories} i18n={i18n} />}
            <GoalsSection goals={review.goals} i18n={i18n} />
            <WealthSection wealth={review.wealth} currency={currency} open={review.open} i18n={i18n} />
          </div>
        </div>
      </ReviewFrame>
    </>
  );
}
