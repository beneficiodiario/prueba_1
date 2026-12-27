import { formatDate } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { GoalView } from "./calc";

type Formatter = Pick<I18n, "t" | "locale">;

/** "45 %" en español, "45%" en inglés. */
export const percentText = (percent: number, { t }: Pick<I18n, "t">): string => t(`${percent} %`, `${percent}%`);

/** En una línea, qué falta para conseguirlo: tarjeta de la lista, inicio y vista de ejemplo. */
export function goalStatus(goal: GoalView, { t, locale }: Formatter): string {
  if (!goal.progress) return t("Su cuenta ya no existe: elige otra", "Its account no longer exists: choose another one");
  const { missingCents, reached, plan } = goal.progress;
  const amount = (cents: number) => formatMoney(cents, goal.currency, { locale, trimZeros: true });
  if (reached) return t("Conseguido", "Reached");
  const missing = t(`Faltan ${amount(missingCents)}`, `${amount(missingCents)} to go`);
  if (!goal.deadline) return missing;
  const date = formatDate(goal.deadline, "medium", locale);
  switch (plan.kind) {
    case "monthly":
      return t(`${amount(plan.monthlyCents)} al mes hasta el ${date}`, `${amount(plan.monthlyCents)} a month until ${date}`);
    case "past":
      return `${missing} · ${t(`la fecha pasó el ${date}`, `the date passed on ${date}`)}`;
    default:
      return `${missing} · ${t(`antes del ${date}`, `before ${date}`)}`;
  }
}

/** Para la tarjeta del inicio: "Viaje a Japón · 45 %, faltan 550 €". */
export function goalInBrief(goal: GoalView, { t, locale }: Formatter): string {
  if (!goal.progress) return `${goal.name} · ${t("sin cuenta vinculada", "no linked account")}`;
  const { percent, missingCents, reached } = goal.progress;
  if (reached) return `${goal.name} · ${t("conseguido", "reached")}`;
  const missing = formatMoney(missingCents, goal.currency, { locale, trimZeros: true });
  return `${goal.name} · ${percentText(percent, { t })}, ${t(`faltan ${missing}`, `${missing} to go`)}`;
}
