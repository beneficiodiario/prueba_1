"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PiggyBank, Plus, Trash2 } from "lucide-react";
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
import { findCategory, type Category } from "@/lib/categories";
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

  const monthLabel = formatMonthLabel(month);
  const isCurrent = month === currentMonth;
  const budgeted = new Set(budgets.map((b) => b.categoryId));

  return (
    <>
      <PageHeader
        title="Presupuestos"
        subtitle="Un límite mensual por categoría de gasto"
        back={{ href: routes.transactions, label: "Movimientos" }}
        actions={
          budgets.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              Nuevo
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
            title="Sin presupuestos todavía"
            description="Ponle un límite mensual a las categorías en las que más gastas. La barra cambia de color cuando te acercas."
            action={
              <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
                Crear presupuesto
              </Button>
            }
            className="rounded-card border border-dashed border-line-strong"
          />
        ) : (
          <>
            <Card radius="blob" className="flex items-center gap-5">
              <ProgressRing value={totals.ratio} size={96} thickness={10} autoTone ariaLabel="Presupuesto total usado">
                <span className="money text-lg font-bold text-fg">{formatPercent(totals.ratio, { signed: false, digits: 0 })}</span>
              </ProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-fg-muted">
                  {isCurrent ? "Este mes llevas" : `En ${monthLabel} gastaste`}
                </p>
                <p className="money text-2xl font-bold leading-tight text-fg">{formatMoney(totals.spent, baseCurrency)}</p>
                <p className="mt-0.5 text-sm text-fg-muted">
                  de {formatMoney(totals.limit, baseCurrency)} ·{" "}
                  {totals.remaining >= 0 ? (
                    <span className="font-medium text-success-fg">
                      {isCurrent ? "te quedan" : "sobraron"} {formatMoney(totals.remaining, baseCurrency)}
                    </span>
                  ) : (
                    <span className="font-medium text-danger-fg">{formatMoney(-totals.remaining, baseCurrency)} de más</span>
                  )}
                </p>
              </div>
            </Card>
            {approximate && <ApproximateHint className="-mt-2 px-1" />}

            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1" aria-label={`Presupuestos de ${monthLabel}`}>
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
                          <span className="block truncate text-[15px] font-medium text-fg">{category.name}</span>
                          <span className="money block text-sm text-fg-muted">
                            {formatMoney(b.spentCents, baseCurrency)} de {formatMoney(b.limitCents, baseCurrency)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "money shrink-0 text-right text-sm font-semibold",
                            left < 0 ? "text-danger-fg" : b.ratio >= 0.85 ? "text-warning-fg" : "text-fg-muted",
                          )}
                        >
                          {left >= 0 ? `Quedan ${formatMoney(left, baseCurrency)}` : `${formatMoney(-left, baseCurrency)} de más`}
                        </span>
                      </span>
                      <ProgressBar value={b.ratio} autoTone ariaLabel={`${category.name}: gastado del presupuesto`} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="px-1 text-center text-xs text-fg-subtle">
              {totals.over > 0
                ? `${totals.over} ${totals.over === 1 ? "presupuesto superado" : "presupuestos superados"} en ${monthLabel}.`
                : `Toca un presupuesto para cambiar su límite.`}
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
  const router = useRouter();
  const formId = useId();
  const [categoryId, setCategoryId] = useState<string | null>(budget?.categoryId ?? null);
  const [limitCents, setLimitCents] = useState<number | null>(budget?.limitCents ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const spent = categoryId ? (spentByCategory[categoryId] ?? 0) : 0;
  const categoryName = categoryId ? findCategory(categoryId, allCategories, "expense").name : null;

  function submit() {
    const local: Record<string, string> = {};
    if (!categoryId) local.categoryId = "Elige una categoría.";
    if (!limitCents || limitCents <= 0) local.monthlyLimitCents = "Introduce un límite mayor que cero.";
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
      toast.success(budget ? "Presupuesto actualizado" : "Presupuesto creado", {
        description: `${categoryName} · ${formatMoney(result.data.monthlyLimitCents, result.data.currency)} al mes`,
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
    toast.success("Presupuesto eliminado");
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={budget ? "Editar presupuesto" : "Nuevo presupuesto"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            Guardar presupuesto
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
            <span className="text-sm font-medium text-fg">Categoría</span>
            {budget ? (
              <div className="flex items-center gap-3 rounded-field bg-surface-sunken px-3 py-2.5">
                <CategoryTile category={findCategory(budget.categoryId, allCategories, "expense")} size="sm" />
                <span className="font-medium text-fg">{categoryName}</span>
              </div>
            ) : categories.length === 0 ? (
              <p className="text-sm text-fg-muted">Ya tienes presupuesto en todas tus categorías de gasto.</p>
            ) : (
              <CategoryPicker
                categories={categories}
                value={categoryId}
                onChange={(id) => {
                  setCategoryId(id);
                  setErrors((e) => ({ ...e, categoryId: "" }));
                }}
                label="Categoría del presupuesto"
                invalid={Boolean(errors.categoryId)}
              />
            )}
            {errors.categoryId && <FieldError>{errors.categoryId}</FieldError>}
          </div>

          <Field
            label="Límite mensual"
            error={errors.monthlyLimitCents || undefined}
            hint={categoryId ? `${monthLabel}: llevas ${formatMoney(spent, baseCurrency)} en esta categoría.` : undefined}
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
              Eliminar presupuesto
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={remove}
        loading={deleting}
        title="¿Eliminar este presupuesto?"
        description="Tus movimientos no cambian; solo dejarás de ver el límite de esta categoría."
        confirmLabel="Eliminar"
      />
    </>
  );
}
