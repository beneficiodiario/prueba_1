import { Card, ListGroup, ListRow } from "@/components/ui";
import { GoalTile } from "@/features/goals/components/goal-card";
import { percentText } from "@/features/goals/text";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { Balance, GoalStep, WealthStep } from "../progress";
import type { Texts } from "../text";
import { ReviewSection } from "./section";

/** Lo que han avanzado los objetivos en el mes. */
export function GoalsSection({ goals, i18n }: { goals: GoalStep[]; i18n: Texts }) {
  const { t, locale } = i18n;
  if (goals.length === 0) return null;
  return (
    <ReviewSection title={t("Objetivos", "Goals")}>
      <ListGroup>
        {goals.map(({ goal, deltaCents }) => {
          const amount = (cents: number) => formatMoney(cents, goal.currency, { locale, trimZeros: true });
          const saved = goal.progress?.savedCents ?? 0;
          return (
            <ListRow
              key={goal.id}
              href={routes.goals}
              leading={<GoalTile goal={goal} />}
              title={goal.name}
              subtitle={`${percentText(goal.progress?.percent ?? 0, { t })} · ${t(`${amount(saved)} de ${amount(goal.targetCents)}`, `${amount(saved)} of ${amount(goal.targetCents)}`)}`}
              trailing={
                <span className="money text-[15px] font-semibold text-fg">
                  {deltaCents === 0 ? <span className="font-medium text-fg-muted">{t("Sin cambios", "No change")}</span> : formatMoney(deltaCents, goal.currency, { locale, signed: true })}
                </span>
              }
              chevron
            />
          );
        })}
      </ListGroup>
    </ReviewSection>
  );
}

function BalanceRow({ label, balance, currency, i18n }: { label: string; balance: Balance; currency: string; i18n: Texts }) {
  const { t, locale } = i18n;
  const amount = (cents: number) => formatMoney(cents, currency, { locale });
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
      <dt className="text-sm font-medium text-fg">{label}</dt>
      <dd className="money text-sm text-fg-muted whitespace-normal! [overflow-wrap:anywhere]">{t(`De ${amount(balance.beforeCents)} a ${amount(balance.afterCents)}`, `From ${amount(balance.beforeCents)} to ${amount(balance.afterCents)}`)}</dd>
    </div>
  );
}

/** Lo que ha cambiado el patrimonio en el mes, solo con lo que está guardado por fecha. */
export function WealthSection({ wealth, currency, open, i18n }: { wealth: WealthStep | null; currency: string; open: boolean; i18n: Texts }) {
  const { t, locale } = i18n;
  if (!wealth) return null;
  return (
    <ReviewSection title={t("Patrimonio", "Net worth")}>
      <Card padding="sm">
        <p className="money font-display text-2xl font-bold text-fg whitespace-normal! [overflow-wrap:anywhere]">{formatMoney(wealth.deltaCents, currency, { locale, signed: true })}</p>
        <p className="mt-0.5 text-sm text-fg-muted">
          {open ? t("En lo que va de mes", "So far this month") : t("De principio a fin de mes", "From the start to the end of the month")}
        </p>
        <dl className="mt-2 divide-y divide-line/80">
          {wealth.accounts && <BalanceRow label={t("Cuentas", "Accounts")} balance={wealth.accounts} currency={currency} i18n={i18n} />}
          {wealth.debts && <BalanceRow label={t("Deudas", "Debts")} balance={wealth.debts} currency={currency} i18n={i18n} />}
        </dl>
        <p className="mt-2 text-xs text-fg-muted">
          {t(
            "No cuenta los inmuebles, las inversiones ni las carteras: Velora no guarda su valor de cada día.",
            "It doesn’t count property, investments or wallets: Velora doesn’t store what they were worth each day.",
          )}
        </p>
      </Card>
    </ReviewSection>
  );
}
