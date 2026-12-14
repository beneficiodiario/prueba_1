"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { CHART_COLORS } from "@/components/charts";
import { AmountInput, Button, ConfirmDialog, Field, Input, SegmentedControl, Select, Sheet, Switch, toast } from "@/components/ui";
import { ColorSwatches } from "@/features/transactions/components/color-swatches";
import type { MoneyAccount, MoneyAccountKind } from "@/lib/db/schema";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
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
  /** Tras eliminarla (el extracto tiene que salir de una página que ya no existe). */
  onDeleted?: () => void;
}

/** Hoja para crear o editar una cuenta. Móntala con una `key` nueva en cada apertura. */
export function AccountSheet({ open, onClose, account, baseCurrency, count, onDeleted }: AccountSheetProps) {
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
      const result = await saveAccountAction(account?.id ?? null, {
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
      toast.success(account ? "Cuenta actualizada" : "Cuenta creada", { description: result.data.name });
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!account) return;
    setDeleting(true);
    const result = await deleteAccountAction(account.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    const n = result.data.unlinked;
    toast.success("Cuenta eliminada", {
      description: n > 0 ? `${n} ${n === 1 ? "movimiento queda" : "movimientos quedan"} sin cuenta` : undefined,
    });
    if (onDeleted) onDeleted();
    else router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={account ? "Editar cuenta" : "Nueva cuenta"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {account ? "Guardar cambios" : "Crear cuenta"}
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
          <Field label="Nombre" error={errors.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="off"
              placeholder={`Ej.: ${accountKind(kind).placeholder}`}
              data-autofocus={account ? undefined : ""}
            />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Tipo">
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
                    {k.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Moneda" error={errors.currency} hint={account ? "No se puede cambiar." : undefined}>
              <Select value={currency} disabled={Boolean(account)} onChange={(e) => setCurrency(e.target.value)}>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="Signo del saldo"
              fullWidth
              value={sign}
              onChange={setSign}
              options={[
                { value: "have", label: "Tengo" },
                { value: "owe", label: "Debo" },
              ]}
            />
            <Field
              label="Saldo actual"
              hint={
                account
                  ? "Si no cuadra con tu banco, escribe aquí el saldo real."
                  : "Lo que hay hoy en la cuenta. A partir de ahora, cada movimiento lo sube o lo baja."
              }
              error={errors.balanceCents}
            >
              <AmountInput currency={currency} valueCents={absCents} onChangeCents={setAbsCents} />
            </Field>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">Color</legend>
            <ColorSwatches value={color} onChange={setColor} />
          </fieldset>

          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${formId}-default`} className="text-sm font-medium text-fg">
              Cuenta principal
              <span className="block font-normal text-fg-subtle">La que viene elegida al apuntar un gasto.</span>
            </label>
            <Switch id={`${formId}-default`} checked={isDefault} onCheckedChange={setIsDefault} disabled={lockedDefault} />
          </div>

          {account && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              Eliminar cuenta
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={deleting}
        title="¿Eliminar esta cuenta?"
        description="Sus movimientos no se borran: se quedan en Movimientos, sin cuenta. No se puede deshacer."
        confirmLabel="Eliminar"
        tone="danger"
      />
    </>
  );
}
