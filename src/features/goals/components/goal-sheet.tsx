"use client";

import { useId, useState, useTransition } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { CHART_COLORS } from "@/components/charts";
import { CurrencyOptions } from "@/components/currency-options";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, ConfirmDialog, Field, Input, SegmentedControl, Select, Sheet, toast } from "@/components/ui";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { ColorSwatches } from "@/features/transactions/components/color-swatches";
import { radioGroupKeyDown, radioTabIndex } from "@/features/transactions/components/radio-keys";
import { cn } from "@/lib/cn";
import { formatMoney, rescaleCents } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteGoalAction, saveGoalAction } from "../actions";
import { planDeadline, type GoalView } from "../calc";
import { DEFAULT_GOAL_ICON, GOAL_ICONS } from "../icons";
import type { GoalAccountOption } from "../service";

export interface GoalSheetProps {
  open: boolean;
  onClose: () => void;
  /** Objetivo a editar. Si es null, se crea uno nuevo. */
  goal: (GoalView & { accountId: string | null; contributionCount: number }) | null;
  accounts: GoalAccountOption[];
  baseCurrency: string;
  today: string;
  /** Cuántos hay ya (para el color inicial). */
  count: number;
  /** Tras crearlo o eliminarlo hay que cambiar de página. */
  onCreated?: (id: string) => void;
  onDeleted?: () => void;
}

/** Hoja para crear o editar un objetivo. Móntala con una `key` nueva en cada apertura. */
export function GoalSheet({ open, onClose, goal, accounts, baseCurrency, today, count, onCreated, onDeleted }: GoalSheetProps) {
  const saveGoal = useAction(saveGoalAction);
  const deleteGoal = useAction(deleteGoalAction);
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [name, setName] = useState(goal?.name ?? "");
  const [icon, setIcon] = useState(goal?.icon ?? DEFAULT_GOAL_ICON);
  const [color, setColor] = useState(goal?.color ?? CHART_COLORS[count % CHART_COLORS.length]);
  const [targetCents, setTargetCents] = useState<number | null>(goal?.targetCents ?? null);
  const [currency, setCurrency] = useState(goal?.currency ?? baseCurrency);
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [mode, setMode] = useState<"manual" | "account">(goal?.accountId ? "account" : "manual");
  const [accountId, setAccountId] = useState<string | null>(goal?.accountId ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const account = mode === "account" ? (accounts.find((a) => a.id === accountId) ?? null) : null;
  const sharing = account?.goals.filter((g) => g.id !== goal?.id) ?? [];
  const currencyLocked = mode === "account" || (goal?.contributionCount ?? 0) > 0;

  /** Cambia la moneda conservando el número escrito. */
  function changeCurrency(next: string) {
    setTargetCents((cents) => rescaleCents(cents, currency, next));
    setCurrency(next);
  }

  // Con una cuenta depende de su saldo y del reparto: se enseña ya creado.
  const savedCents = goal?.source.kind === "manual" ? (goal.progress?.savedCents ?? 0) : 0;
  const plan = mode === "manual" && targetCents ? planDeadline(targetCents - savedCents, deadline || null, today) : null;
  const deadlineHint =
    plan?.kind === "monthly" && plan.monthlyCents > 0
      ? t(
          `Tendrías que apartar ${formatMoney(plan.monthlyCents, currency, { locale })} al mes.`,
          `You'd need to set aside ${formatMoney(plan.monthlyCents, currency, { locale })} a month.`,
        )
      : t("Con una fecha te decimos cuánto apartar cada mes.", "With a date, we tell you how much to set aside each month.");

  function submit() {
    const problems: Record<string, string> = {};
    if (!name.trim()) problems.name = t("Ponle un nombre.", "Give it a name.");
    if (!targetCents) problems.targetCents = t("Escribe cuánto quieres juntar.", "Enter how much you want to save.");
    if (mode === "account" && !account) problems.accountId = t("Elige una cuenta.", "Choose an account.");
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    startTransition(async () => {
      const result = await saveGoal(goal?.id ?? null, { name, icon, color, targetCents, currency, deadline: deadline || null, accountId: account?.id ?? null });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(goal ? t("Objetivo actualizado", "Goal updated") : t("Objetivo creado", "Goal created"), { description: result.data.name });
      onClose();
      if (!goal && onCreated) onCreated(result.data.id);
      else router.refresh();
    });
  }

  async function remove() {
    if (!goal) return;
    setDeleting(true);
    const result = await deleteGoal(goal.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    toast.success(t("Objetivo eliminado", "Goal deleted"));
    if (onDeleted) onDeleted();
    else router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={goal ? t("Editar objetivo", "Edit goal") : t("Nuevo objetivo", "New goal")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {goal ? t("Guardar cambios", "Save changes") : t("Crear objetivo", "Create goal")}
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
          <Field label={t("Nombre", "Name")} error={errors.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="off"
              placeholder={t("Ej.: Viaje a Japón", "E.g. Trip to Japan")}
              data-autofocus={goal ? undefined : ""}
            />
          </Field>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel={t("Cómo avanza", "How it grows")}
              fullWidth
              value={mode}
              onChange={(next) => {
                setMode(next);
                if (next !== "account") return;
                // Con una sola cuenta no hay nada que elegir.
                const picked = accounts.find((a) => a.id === accountId) ?? (accounts.length === 1 ? accounts[0] : null);
                setAccountId(picked?.id ?? null);
                if (picked) changeCurrency(picked.currency);
              }}
              options={[
                { value: "manual", label: t("Aparto a mano", "I set it aside") },
                { value: "account", label: t("Con una cuenta", "With an account") },
              ]}
            />
            <p className="text-sm text-fg-muted">
              {mode === "manual"
                ? t(
                    "Apuntas lo que vas reservando del dinero que ya tienes. No crea gastos ni cambia tus saldos.",
                    "You note down what you reserve from the money you already have. It doesn't add expenses or change your balances.",
                  )
                : t(
                    "El saldo de la cuenta hace de avance: sube y baja solo con sus movimientos.",
                    "The account balance is your progress: it goes up and down with its transactions.",
                  )}
            </p>
            {mode === "account" &&
              (accounts.length === 0 ? (
                <p className="rounded-card bg-surface-sunken p-4 text-sm text-fg-muted">
                  {t("Aún no tienes ninguna cuenta.", "You don't have any accounts yet.")}{" "}
                  <Link href={routes.accounts} className="font-semibold text-brand-fg underline underline-offset-2">
                    {t("Crear una cuenta", "Create an account")}
                  </Link>
                </p>
              ) : (
                <Field
                  label={t("Cuenta", "Account")}
                  error={errors.accountId}
                  hint={
                    sharing.length > 0
                      ? t(
                          `También la usa ${sharing.map((g) => `«${g.name}»`).join(", ")}. El saldo se reparte: llena primero el objetivo con la fecha más próxima y lo que sobra pasa al siguiente.`,
                          `Also used by ${sharing.map((g) => `“${g.name}”`).join(", ")}. The balance is shared out: it fills the goal with the closest date first, and what's left goes to the next one.`,
                        )
                      : undefined
                  }
                >
                  <AccountSelect
                    accounts={accounts}
                    value={accountId}
                    emptyLabel={t("Elige una cuenta", "Choose an account")}
                    onChange={(next) => {
                      setAccountId(next?.id ?? null);
                      if (next) changeCurrency(next.currency);
                    }}
                  />
                </Field>
              ))}
            {mode === "account" && goal && goal.contributionCount > 0 && (
              <p className="text-sm text-fg-subtle">
                {t(
                  "Tus aportaciones a mano se guardan, pero no cuentan mientras avance con la cuenta.",
                  "Your manual contributions are kept, but they don't count while it follows the account.",
                )}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label={t("Quiero juntar", "I want to save")} error={errors.targetCents}>
              <AmountInput currency={currency} valueCents={targetCents} onChangeCents={setTargetCents} />
            </Field>
            <Field
              label={t("Moneda", "Currency")}
              error={errors.currency}
              hint={mode === "account" ? t("La de la cuenta.", "The account's currency.") : currencyLocked ? t("Ya tiene aportaciones: no se puede cambiar.", "It already has contributions, so it can't be changed.") : undefined}
            >
              <Select value={currency} disabled={currencyLocked} onChange={(e) => changeCurrency(e.target.value)}>
                <CurrencyOptions current={currency} />
              </Select>
            </Field>
          </div>

          <Field label={t("Fecha límite (opcional)", "Deadline (optional)")} error={errors.deadline} hint={deadlineHint}>
            <Input type="date" min={today} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">{t("Icono", "Icon")}</legend>
            <div
              role="radiogroup"
              aria-label={t("Icono", "Icon")}
              onKeyDown={(e) => radioGroupKeyDown(e, (i) => setIcon(GOAL_ICONS[i].key))}
              className="grid grid-cols-6 gap-1.5 sm:grid-cols-9"
            >
              {GOAL_ICONS.map(({ key, label }, i) => {
                const selected = key === icon;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={radioTabIndex(i, GOAL_ICONS.findIndex((g) => g.key === icon))}
                    aria-label={label[lang]}
                    onClick={() => setIcon(key)}
                    className={cn(
                      "squircle grid aspect-square min-h-11 place-items-center transition-[background-color,color,transform] duration-200 ease-out-quart active:scale-90",
                      selected ? "text-white" : "bg-surface-sunken text-fg-muted hover:text-fg",
                    )}
                    style={selected ? { backgroundColor: color } : undefined}
                  >
                    <CategoryIcon name={key} className="size-5" />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">{t("Color", "Colour")}</legend>
            <ColorSwatches value={color} onChange={setColor} />
          </fieldset>

          {goal && (
            <Button variant="ghost-danger" size="sm" leftIcon={<Trash2 />} onClick={() => setConfirm(true)} className="self-center">
              {t("Eliminar objetivo", "Delete goal")}
            </Button>
          )}
        </form>
      </Sheet>
      <DeleteGoalDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={remove} loading={deleting} />
    </>
  );
}

export function DeleteGoalDialog(props: { open: boolean; onClose: () => void; onConfirm: () => void; loading: boolean }) {
  const { t } = useI18n();
  return (
    <ConfirmDialog
      {...props}
      title={t("¿Eliminar este objetivo?", "Delete this goal?")}
      description={t(
        "Se borran también sus aportaciones. Tu dinero, tus cuentas y tus movimientos no cambian. No se puede deshacer.",
        "Its contributions are deleted too. Your money, accounts and transactions don't change. This can't be undone.",
      )}
      confirmLabel={t("Eliminar", "Delete")}
      tone="danger"
    />
  );
}
