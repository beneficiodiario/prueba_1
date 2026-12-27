"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Trash2 } from "lucide-react";
import { CurrencyOptions } from "@/components/currency-options";
import { rescaleCents } from "@/lib/money";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { CHART_COLORS } from "@/components/charts";
import { AmountInput, Button, ConfirmDialog, Field, Input, SegmentedControl, Select, Sheet, Switch, toast } from "@/components/ui";
import { ColorSwatches } from "@/features/transactions/components/color-swatches";
import type { MoneyAccount, MoneyAccountKind } from "@/lib/db/schema";
import { deleteAccountAction, saveAccountAction } from "../actions";
import { ACCOUNT_KINDS, accountKind, type AccountBalance } from "../calc";

export interface AccountSheetProps {
  open: boolean;
  onClose: () => void;
  /** Cuenta a editar. Si es null, se crea una nueva. */
  account: (MoneyAccount & AccountBalance) | null;
  baseCurrency: string;
  /** Cuántas cuentas hay ya (para el color inicial y para saber si es la primera). */
  count: number;
  /** Con cuántas personas está compartida (se avisa al eliminarla). */
  sharedWith?: number;
  /** Tras eliminarla (el extracto tiene que salir de una página que ya no existe). */
  onDeleted?: () => void;
}

/** Hoja para crear o editar una cuenta. Móntala con una `key` nueva en cada apertura. */
export function AccountSheet({ open, onClose, account, baseCurrency, count, sharedWith = 0, onDeleted }: AccountSheetProps) {
  const saveAccount = useAction(saveAccountAction);
  const deleteAccount = useAction(deleteAccountAction);
  const { t, lang } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<MoneyAccountKind>(account?.kind ?? "bank");
  const [currency, setCurrency] = useState(account?.currency ?? baseCurrency);
  const [sign, setSign] = useState<"have" | "owe">(account && account.balanceCents < 0 ? "owe" : "have");
  const [absCents, setAbsCents] = useState<number | null>(account ? Math.abs(account.balanceCents) : null);
  const [color, setColor] = useState(account?.color ?? CHART_COLORS[count % CHART_COLORS.length]);
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? count === 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // La principal solo deja de serlo al elegir otra: aquí no se puede apagar.
  const lockedDefault = account ? account.isDefault : count === 0;

  function submit() {
    const balanceCents = (sign === "owe" ? -1 : 1) * (absCents ?? 0) || 0;
    startTransition(async () => {
      const result = await saveAccount(account?.id ?? null, {
        name,
        kind,
        currency,
        color,
        isDefault,
        // Al editar, el saldo solo viaja si se ha cambiado: así no pisa un gasto apuntado entretanto.
        balanceCents: account && balanceCents === account.balanceCents ? undefined : balanceCents,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(account ? t("Cuenta actualizada", "Account updated") : t("Cuenta creada", "Account created"), { description: result.data.name });
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!account) return;
    setDeleting(true);
    const result = await deleteAccount(account.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    const { unlinked: n, stoppedSharing } = result.data;
    const left = t(
      `${n} ${n === 1 ? "movimiento queda" : "movimientos quedan"} sin cuenta.`,
      `${n} ${n === 1 ? "transaction now has" : "transactions now have"} no account.`,
    );
    const hidden = t(
      "Para que no se vean, tu perfil público ya no enseña los movimientos sin cuenta.",
      "To keep them private, your public profile no longer shows transactions with no account.",
    );
    toast.success(t("Cuenta eliminada", "Account deleted"), {
      description: n > 0 ? [left, ...(stoppedSharing ? [hidden] : [])].join(" ") : undefined,
    });
    if (onDeleted) onDeleted();
    else router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={account ? t("Editar cuenta", "Edit account") : t("Nueva cuenta", "New account")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {account ? t("Guardar cambios", "Save changes") : t("Crear cuenta", "Create account")}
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
              placeholder={`${t("Ej.:", "E.g.")} ${accountKind(kind).placeholder[lang]}`}
              data-autofocus={account ? undefined : ""}
            />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label={t("Tipo", "Type")}>
              <Select
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as MoneyAccountKind;
                  setKind(next);
                  // Una tarjeta de crédito nueva suele tener saldo a deber.
                  if (!account && absCents === null) setSign(next === "card" ? "owe" : "have");
                }}
              >
                {ACCOUNT_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label[lang]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Moneda", "Currency")} error={errors.currency} hint={account ? t("No se puede cambiar.", "This can't be changed.") : undefined}>
              <Select
                value={currency}
                disabled={Boolean(account)}
                onChange={(e) => {
                  setCurrency(e.target.value);
                  setAbsCents((cents) => rescaleCents(cents, currency, e.target.value));
                }}
              >
                <CurrencyOptions current={currency} />
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel={t("Signo del saldo", "Balance sign")}
              fullWidth
              value={sign}
              onChange={setSign}
              options={[
                { value: "have", label: t("Tengo", "I have") },
                { value: "owe", label: t("Debo", "I owe") },
              ]}
            />
            <Field
              label={t("Saldo actual", "Current balance")}
              hint={
                account
                  ? t("Si no cuadra con tu banco, escribe aquí el saldo real.", "If it doesn't match your bank, enter the real balance here.")
                  : t("Lo que hay hoy en la cuenta. A partir de ahora, cada movimiento lo sube o lo baja.", "What's in the account today. From now on, each transaction moves it up or down.")
              }
              error={errors.balanceCents}
            >
              <AmountInput currency={currency} valueCents={absCents} onChangeCents={setAbsCents} />
            </Field>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">{t("Color", "Colour")}</legend>
            <ColorSwatches value={color} onChange={setColor} />
          </fieldset>

          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${formId}-default`} className="text-sm font-medium text-fg">
              {t("Cuenta principal", "Main account")}
              <span className="block font-normal text-fg-subtle">{t("La que viene elegida al apuntar un gasto.", "The one already selected when you add an expense.")}</span>
            </label>
            <Switch id={`${formId}-default`} checked={isDefault} onCheckedChange={setIsDefault} disabled={lockedDefault} />
          </div>

          {account && (
            <Button
              variant="ghost-danger"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center"
            >
              {t("Eliminar cuenta", "Delete account")}
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={deleting}
        title={t("¿Eliminar esta cuenta?", "Delete this account?")}
        description={
          sharedWith > 0
            ? t("Las personas con las que la compartes dejarán de verla. Sus movimientos se quedan en tus Movimientos, sin cuenta. No se puede deshacer.", "The people you share it with will lose access. Its transactions stay in your Transactions, with no account. This can't be undone.")
            : t("Sus movimientos no se borran: se quedan en Movimientos, sin cuenta. No se puede deshacer.", "Its transactions aren't deleted: they stay in Transactions, with no account. This can't be undone.")
        }
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}
