import { CategoryIcon } from "@/components/category-icon";
import { Badge, IconTile, ProgressBar } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { I18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { GoalView } from "../calc";
import { goalStatus, percentText } from "../text";

/** Icono del objetivo sobre su color. */
export function GoalTile({ goal, size }: { goal: Pick<GoalView, "icon" | "color">; size?: "sm" | "md" | "lg" }) {
  return <IconTile icon={<CategoryIcon name={goal.icon} />} color={goal.color} size={size} />;
}

/** De dónde sale el avance: el nombre de la cuenta o «A mano». */
function sourceText({ source }: GoalView, t: I18n["t"]): string {
  if (source.kind === "account") return source.account.name;
  return source.kind === "manual" ? t("A mano", "Manual") : t("Sin cuenta", "No account");
}

/** Resumen de un objetivo: cuánto hay, cuánto se quiere y qué falta. Sin enlace: lo pone quien lo usa. */
export function GoalSummary({ goal, i18n, showSource = false }: { goal: GoalView; i18n: Pick<I18n, "t" | "locale">; showSource?: boolean }) {
  const { t, locale } = i18n;
  const { progress } = goal;
  const amount = (cents: number) => formatMoney(cents, goal.currency, { locale, trimZeros: true });
  return (
    <div className="flex h-full flex-col gap-3">
      <span className="flex items-start gap-3">
        <GoalTile goal={goal} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words font-semibold leading-snug text-fg">{goal.name}</span>
          <span className="mt-0.5 block text-sm text-fg-muted [overflow-wrap:anywhere]">
            {progress
              ? t(`${amount(progress.savedCents)} de ${amount(goal.targetCents)}`, `${amount(progress.savedCents)} of ${amount(goal.targetCents)}`)
              : amount(goal.targetCents)}
          </span>
        </span>
        {progress && (
          <span className={cn("money shrink-0 text-lg font-bold", progress.reached ? "text-success-fg" : "text-fg")}>{percentText(progress.percent, i18n)}</span>
        )}
      </span>
      <ProgressBar
        value={(progress?.percent ?? 0) / 100}
        tone={progress?.reached ? "success" : "brand"}
        ariaLabel={t(`Avance de ${goal.name}`, `${goal.name} progress`)}
      />
      <span className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className={cn("min-w-0", progress?.reached ? "font-semibold text-success-fg" : progress ? "text-fg-muted" : "text-warning-fg")}>{goalStatus(goal, i18n)}</span>
        {showSource && (
          <Badge size="sm" className="max-w-full">
            <span className="truncate">{sourceText(goal, t)}</span>
          </Badge>
        )}
      </span>
    </div>
  );
}
