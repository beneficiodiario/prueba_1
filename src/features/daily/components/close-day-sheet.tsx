"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Sheet } from "@/components/ui";
import type { TransactionDTO } from "@/features/transactions/types";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { ClosedGoal, DayExpense, ToClose } from "../types";

interface CloseDaySheetProps {
  open: boolean;
  onClose: () => void;
  view: ToClose;
  categories: Category[];
  busy: boolean;
  onAdd: () => void;
  onEdit: (transaction: TransactionDTO) => void;
  onConfirm: () => void;
}

/** Repaso de ayer antes de cerrarlo: lo apuntado, lo que falta y qué ha salido de las metas. */
export function CloseDaySheet({ open, onClose, view, categories, busy, onAdd, onEdit, onConfirm }: CloseDaySheetProps) {
  const { t, locale } = useI18n();
  const missingTime = view.expenses.some((e) => e.needsTime);

  return (
    <Sheet
      open={open}
      onClose={busy ? () => {} : onClose}
      title={t("¿Falta algo de ayer?", "Is anything missing from yesterday?")}
      description={<span className="block first-letter:uppercase">{formatDate(view.yesterday, "long", locale)}</span>}
      footer={
        <Button size="lg" fullWidth loading={busy} onClick={onConfirm} className="justify-between!" data-autofocus="">
          <span>{t("Está todo", "That’s everything")}</span>
          <span className="rounded-pill bg-white/20 px-2.5 py-1 text-sm">+{view.gain} XP</span>
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {view.expenses.length > 0 ? (
          <ul className="-mx-2 flex flex-col">
            {view.expenses.map((expense) => (
              <ExpenseRow key={expense.transaction.id} expense={expense} categories={categories} onEdit={onEdit} />
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-fg-muted">{t("Ayer no apuntaste ningún gasto.", "You didn’t add any expenses yesterday.")}</p>
        )}
        {missingTime ? (
          <p className="rounded-card bg-warning/12 px-4 py-3 text-sm text-warning-fg">
            {t("Hay una compra sin hora y puede romper una meta. Pónsela: sin ella no se da por buena.", "One purchase has no time and could break a goal. Add it: without it, the goal doesn’t count as met.")}
          </p>
        ) : null}
        <Button variant="secondary" fullWidth leftIcon={<Plus aria-hidden />} onClick={onAdd}>
          {t("Añadir un gasto", "Add an expense")}
        </Button>
        {view.velora || view.personal ? (
          <div className="flex flex-col gap-2">
            {view.velora ? <GoalResult goal={view.velora} /> : null}
            {view.personal ? <GoalResult goal={view.personal} /> : null}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function ExpenseRow({ expense: { transaction: tx, counts, needsTime }, categories, onEdit }: { expense: DayExpense; categories: Category[]; onEdit: (transaction: TransactionDTO) => void }) {
  const { t, locale, lang } = useI18n();
  const details = [tx.time, counts ? null : t("no cuenta para las metas", "doesn’t count towards goals")].filter(Boolean).join(" · ");
  return (
    <li>
      <button type="button" onClick={() => onEdit(tx)} className="flex min-h-13 w-full items-center gap-3 rounded-card px-2 py-2 text-left transition-colors hover:bg-surface-sunken">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-fg">{tx.merchant || categoryName(findCategory(tx.categoryId, categories), lang)}</span>
          {needsTime ? (
            <span className="block text-sm font-semibold text-warning-fg">{t("Poner la hora", "Add the time")}</span>
          ) : details ? (
            <span className="block text-sm text-fg-muted">{details}</span>
          ) : null}
        </span>
        <span className="money shrink-0 font-semibold text-fg">{formatMoney(tx.amountCents, tx.currency, { locale })}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
      </button>
    </li>
  );
}

function GoalResult({ goal }: { goal: ClosedGoal }) {
  const { t } = useI18n();
  const met = goal.outcome === "met";
  const result = met
    ? t("Conseguida", "Met")
    : goal.outcome === "time"
      ? t("Falta la hora de una compra", "A purchase has no time")
      : t("No ha salido, pero contarlo suma", "Missed, but owning up counts");
  return (
    <div className={cn("flex items-center justify-between gap-3 rounded-card px-4 py-3", met ? "bg-success/12" : "bg-surface-sunken")}>
      <div className="min-w-0">
        <p className="font-semibold leading-snug text-fg">{goal.text}</p>
        <p className={cn("text-sm", met ? "text-success-fg" : "text-fg-muted")}>{result}</p>
      </div>
      <p className={cn("shrink-0 font-display text-xl font-extrabold", met ? "text-success-fg" : "text-fg-muted")}>+{goal.xp}</p>
    </div>
  );
}
