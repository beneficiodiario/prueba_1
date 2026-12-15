"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PiggyBank, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import {
  AmountInput,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  FieldError,
  PageHeader,
  ProgressBar,
  ProgressRing,
  Sheet,
  toast,
} from "@/components/ui";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatMoney, formatPercent } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteBudgetAction, saveBudgetAction } from "../actions";
import { capitalize, formatMonthLabel } from "../period";
import type { BudgetProgressDTO } from "../types";
import { CategoryPicker } from "./category-picker";
import { CategoryTile } from "./category-tile";
import { MonthStepper } from "./month-stepper";
import { ApproximateHint } from "./period-overview";
import { useUrlParams } from "./use-url-params";

export interface BudgetsViewProps {
  month: string;
  currentMonth: string;
  baseCurrency: string;
  categories: Category[];
  budgets: BudgetProgressDTO[];
  /** Gasto del mes por categoría (moneda base), para orientar al fijar el límite. */
  spentByCategory: Record<string, number>;
  approximate: boolean;
}

type Editing = { open: boolean; budget: BudgetProgressDTO | null };

export function BudgetsView({ month, currentMonth, baseCurrency, categories, budgets, spentByCategory, approximate }: BudgetsViewProps) {
  const { t, locale, lang } = useI18n();
  const { update, isPending } = useUrlParams();
  const [editing, setEditing] = useState<Editing>({ open: false, budget: null });
  const [session, setSession] = useState(0);

  const open = (budget: BudgetProgressDTO | null) => {
    setSession((s) => s + 1);
    setEditing({ open: true, budget });
  };

  const totals = useMemo(() => {
    const spent = budgets.reduce((s, b) => s + b.spentCents, 0);
    const limit = budgets.reduce((s, b) => s + b.limitCents, 0);
    return { spent, limit, remaining: limit - spent, ratio: limit > 0 ? spent / limit : 0, over: budgets.filter((b) => b.ratio > 1).length };
  }, [budgets]);

  const monthLabel = formatMonthLabel(month, locale);
  const isCurrent = month === currentMonth;
  const budgeted = new Set(budgets.map((b) => b.categoryId));

  return (
    <>
      <PageHeader
        title={t("Presupuestos", "Budgets")}
        subtitle={t("Un límite mensual por categoría de gasto", "A monthly limit for each expense category")}
        back={{ href: routes.transactions, label: t("Movimientos", "Transactions") }}
        actions={
          budgets.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              {t("Nuevo", "New")}
            </Button>
          ) : undefined
        }
        className="pb-4"
      />

      <MonthStepper
        month={month}
        max={currentMonth}
        onChange={(m) => update({ mes: m === currentMonth ? null : m })}
        className="mb-5 sm:max-w-72"
      />

      <div className={cn("flex flex-col gap-5 transition-opacity duration-200", isPending && "opacity-60")}>
        {budgets.length === 0 ? (
          <EmptyState
            icon={<PiggyBank />}
            title={t("Sin presupuestos todavía", "No budgets yet")}
            description={t("Ponle un límite mensual a las categorías en las que más gastas. La barra cambia de color cuando te acercas.", "Set a monthly limit for the categories you spend most on. The bar changes colour as you get close.")}
            action={
              <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
                {t("Crear presupuesto", "Create budget")}
              </Button>
            }
            className="rounded-card border border-dashed border-line-strong"
          />
        ) : (
          <>
            <Card radius="blob" className="flex items-center gap-5">
              <ProgressRing value={totals.ratio} size={96} thickness={10} autoTone ariaLabel={t("Presupuesto total usado", "Total budget used")}>
                <span className="money text-lg font-bold text-fg">{formatPercent(totals.ratio, { locale, signed: false, digits: 0 })}</span>
              </ProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-fg-muted">
                  {isCurrent ? t("Este mes llevas", "Spent this month") : t(`En ${monthLabel} gastaste`, `Spent in ${monthLabel}`)}
                </p>
                <p className="money text-2xl font-bold leading-tight text-fg">{formatMoney(totals.spent, baseCurrency, { locale })}</p>
                <p className="mt-0.5 text-sm text-fg-muted">
                  {t("de", "of")} {formatMoney(totals.limit, baseCurrency, { locale })} ·{" "}
                  {totals.remaining >= 0 ? (
                    <span className="font-medium text-success-fg">
                      {t(
                        `${isCurrent ? "te quedan" : "sobraron"} ${formatMoney(totals.remaining, baseCurrency, { locale })}`,
                        `${formatMoney(totals.remaining, baseCurrency, { locale })} ${isCurrent ? "left" : "left over"}`,
                      )}
                    </span>
                  ) : (
                    <span className="font-medium text-danger-fg">{formatMoney(-totals.remaining, baseCurrency, { locale })} {t("de más", "over")}</span>
                  )}
                </p>
              </div>
            </Card>
            {approximate && <ApproximateHint className="-mt-2 px-1" />}

            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1" aria-label={t(`Presupuestos de ${monthLabel}`, `Budgets for ${monthLabel}`)}>
              {budgets.map((b) => {
                const category = findCategory(b.categoryId, categories, "expense");
                const left = b.limitCents - b.spentCents;
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => open(b)}
                      className="flex w-full flex-col gap-2.5 px-4 py-3.5 text-left transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.985]"
                    >
                      <span className="flex w-full items-center gap-3">
                        <CategoryTile category={category} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-fg">{categoryName(category, lang)}</span>
                          <span className="money block text-sm text-fg-muted">
                            {formatMoney(b.spentCents, baseCurrency, { locale })} {t("de", "of")} {formatMoney(b.limitCents, baseCurrency, { locale })}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "money shrink-0 text-right text-sm font-semibold",
                            left < 0 ? "text-danger-fg" : b.ratio >= 0.85 ? "text-warning-fg" : "text-fg-muted",
                          )}
                        >
                          {left >= 0
                            ? t(`Quedan ${formatMoney(left, baseCurrency, { locale })}`, `${formatMoney(left, baseCurrency, { locale })} left`)
                            : `${formatMoney(-left, baseCurrency, { locale })} ${t("de más", "over")}`}
                        </span>
                      </span>
                      <ProgressBar value={b.ratio} autoTone ariaLabel={`${categoryName(category, lang)}: ${t("gastado del presupuesto", "budget used")}`} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="px-1 text-center text-xs text-fg-subtle">
              {totals.over > 0
                ? t(
                    `${totals.over} ${totals.over === 1 ? "presupuesto superado" : "presupuestos superados"} en ${monthLabel}.`,
                    `${totals.over} ${totals.over === 1 ? "budget" : "budgets"} exceeded in ${monthLabel}.`,
                  )
                : t("Toca un presupuesto para cambiar su límite.", "Tap a budget to change its limit.")}
            </p>
          </>
        )}
      </div>

      <BudgetSheet
        key={session}
        open={editing.open}
        budget={editing.budget}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
        categories={categories.filter((c) => c.kind === "expense" && (c.id === editing.budget?.categoryId || !budgeted.has(c.id)))}
        allCategories={categories}
        baseCurrency={baseCurrency}
        spentByCategory={spentByCategory}
        monthLabel={capitalize(monthLabel)}
      />
    </>
  );
}

function BudgetSheet({
  open,
  budget,
  onClose,
  categories,
  allCategories,
  baseCurrency,
  spentByCategory,
  monthLabel,
}: {
  open: boolean;
  budget: BudgetProgressDTO | null;
  onClose: () => void;
  categories: Category[];
  allCategories: Category[];
  baseCurrency: string;
  spentByCategory: Record<string, number>;
  monthLabel: string;
}) {
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [categoryId, setCategoryId] = useState<string | null>(budget?.categoryId ?? null);
  const [limitCents, setLimitCents] = useState<number | null>(budget?.limitCents ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const spent = categoryId ? (spentByCategory[categoryId] ?? 0) : 0;
  const selectedName = categoryId ? categoryName(findCategory(categoryId, allCategories, "expense"), lang) : null;

  function submit() {
    const local: Record<string, string> = {};
    if (!categoryId) local.categoryId = t("Elige una categoría.", "Choose a category.");
    if (!limitCents || limitCents <= 0) local.monthlyLimitCents = t("Introduce un límite mayor que cero.", "Enter a limit greater than zero.");
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    startTransition(async () => {
      const result = await saveBudgetAction({ categoryId, monthlyLimitCents: limitCents });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(budget ? t("Presupuesto actualizado", "Budget updated") : t("Presupuesto creado", "Budget created"), {
        description: `${selectedName} · ${formatMoney(result.data.monthlyLimitCents, result.data.currency, { locale })} ${t("al mes", "a month")}`,
      });
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!budget) return;
    setDeleting(true);
    const result = await deleteBudgetAction(budget.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirmOpen(false);
    onClose();
    toast.success(t("Presupuesto eliminado", "Budget deleted"));
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={budget ? t("Editar presupuesto", "Edit budget") : t("Nuevo presupuesto", "New budget")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {t("Guardar presupuesto", "Save budget")}
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg">{t("Categoría", "Category")}</span>
            {budget ? (
              <div className="flex items-center gap-3 rounded-field bg-surface-sunken px-3 py-2.5">
                <CategoryTile category={findCategory(budget.categoryId, allCategories, "expense")} size="sm" />
                <span className="font-medium text-fg">{selectedName}</span>
              </div>
            ) : categories.length === 0 ? (
              <p className="text-sm text-fg-muted">{t("Ya tienes presupuesto en todas tus categorías de gasto.", "All your expense categories already have a budget.")}</p>
            ) : (
              <CategoryPicker
                categories={categories}
                value={categoryId}
                onChange={(id) => {
                  setCategoryId(id);
                  setErrors((e) => ({ ...e, categoryId: "" }));
                }}
                label={t("Categoría del presupuesto", "Budget category")}
                invalid={Boolean(errors.categoryId)}
              />
            )}
            {errors.categoryId && <FieldError>{errors.categoryId}</FieldError>}
          </div>

          <Field
            label={t("Límite mensual", "Monthly limit")}
            error={errors.monthlyLimitCents || undefined}
            hint={
              categoryId
                ? t(
                    `${monthLabel}: llevas ${formatMoney(spent, baseCurrency, { locale })} en esta categoría.`,
                    `${monthLabel}: ${formatMoney(spent, baseCurrency, { locale })} spent in this category.`,
                  )
                : undefined
            }
          >
            <AmountInput
              currency={baseCurrency}
              valueCents={limitCents}
              onChangeCents={(c) => {
                setLimitCents(c);
                setErrors((e) => ({ ...e, monthlyLimitCents: "" }));
              }}
              data-autofocus={budget ? "" : undefined}
            />
          </Field>

          {budget && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirmOpen(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              {t("Eliminar presupuesto", "Delete budget")}
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={remove}
        loading={deleting}
        title={t("¿Eliminar este presupuesto?", "Delete this budget?")}
        description={t("Tus movimientos no cambian; solo dejarás de ver el límite de esta categoría.", "Your transactions stay the same; you just won't see a limit for this category any more.")}
        confirmLabel={t("Eliminar", "Delete")}
      />
    </>
  );
}
