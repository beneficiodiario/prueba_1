"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, ReceiptText, Trash2 } from "lucide-react";
import {
  AmountInput,
  Button,
  Chip,
  ConfirmDialog,
  Field,
  FieldError,
  Input,
  Select,
  SegmentedControl,
  Sheet,
  Switch,
  Textarea,
  toast,
} from "@/components/ui";
import { defaultAccount, type AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { PAYMENT_METHODS, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { addDays, todayISO } from "@/lib/dates";
import type { PaymentMethod, TransactionKind } from "@/lib/db/schema";
import { SUPPORTED_CURRENCIES, formatMoney } from "@/lib/money";
import { createTransactionAction, deleteTransactionAction, restoreTransactionAction, updateTransactionAction } from "../actions";
import type { TransactionDTO } from "../types";
import { CategoryPicker } from "./category-picker";
import { ReceiptViewer } from "./receipt-viewer";

export interface TransactionFormSheetProps {
  open: boolean;
  onClose: () => void;
  /** Movimiento a editar. Si falta, el formulario crea uno nuevo. */
  transaction?: TransactionDTO | null;
  /** Tipo inicial para un movimiento nuevo. */
  defaultKind?: TransactionKind;
  /** Todas las categorías del usuario (`getUserCategories`). */
  categories: Category[];
  /** Cuentas de la persona. Sin ninguna, el formulario no habla de cuentas. */
  accounts?: readonly AccountOption[];
  /** Cuenta inicial de un movimiento nuevo; si falta o no existe, la principal. */
  defaultAccountId?: string | null;
  /** Moneda base del usuario: la moneda por defecto del formulario. */
  baseCurrency: string;
  /** Tras guardar (además de `router.refresh()`). */
  onSaved?: (transaction: TransactionDTO) => void;
  /** Tras borrar (además de `router.refresh()` y el aviso con "Deshacer"). */
  onDeleted?: (transaction: TransactionDTO) => void;
}

/**
 * Hoja para añadir o editar un gasto/ingreso. Reutilizable desde cualquier pantalla:
 * guarda con Server Actions, muestra errores por campo y refresca la ruta actual.
 */
export function TransactionFormSheet(props: TransactionFormSheetProps) {
  // Cada apertura empieza con un formulario limpio (sin cortar la animación de cierre).
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((s) => s + 1);
  }
  return <TransactionFormSheetInner key={session} {...props} />;
}

type Errors = Record<string, string>;

const TAX_RATES = [21, 10, 4] as const;

function TransactionFormSheetInner({
  open,
  onClose,
  transaction,
  defaultKind = "expense",
  categories,
  accounts = [],
  defaultAccountId,
  baseCurrency,
  onSaved,
  onDeleted,
}: TransactionFormSheetProps) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const formId = useId();
  const editing = Boolean(transaction);

  const [kind, setKind] = useState<TransactionKind>(transaction?.kind ?? defaultKind);
  const [amountCents, setAmountCents] = useState<number | null>(transaction?.amountCents ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(transaction?.categoryId ?? null);
  const [date, setDate] = useState(transaction?.date ?? todayISO());
  const [merchant, setMerchant] = useState(transaction?.merchant ?? "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(transaction?.paymentMethod ?? null);
  const [initialAccount] = useState(() =>
    transaction
      ? accounts.find((a) => a.id === transaction.accountId)
      : (accounts.find((a) => a.id === defaultAccountId) ?? defaultAccount(accounts)),
  );
  const [accountId, setAccountId] = useState<string | null>(initialAccount?.id ?? null);
  const [currency, setCurrency] = useState(transaction?.currency ?? initialAccount?.currency ?? baseCurrency);
  const [note, setNote] = useState(transaction?.note ?? "");
  const [taxIncluded, setTaxIncluded] = useState(transaction?.taxCents != null);
  const [taxCents, setTaxCents] = useState<number | null>(transaction?.taxCents ?? null);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(transaction && (transaction.note || transaction.taxCents != null || transaction.currency !== baseCurrency)),
  );
  const [errors, setErrors] = useState<Errors>({});
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const kindCategories = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);
  const isExpense = kind === "expense";
  const ids = { amount: `${formId}-amount`, category: `${formId}-category-error`, date: `${formId}-date` };

  const clearError = (key: string) =>
    setErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });

  const changeKind = (next: TransactionKind) => {
    setKind(next);
    if (categoryId && !categories.some((c) => c.id === categoryId && c.kind === next)) setCategoryId(null);
    clearError("categoryId");
  };

  const currencies = useMemo(() => {
    const list: { code: string; name: string }[] = SUPPORTED_CURRENCIES.map((c) => ({ code: c.code, name: c.name }));
    if (!list.some((c) => c.code === currency)) list.unshift({ code: currency, name: currency });
    return list;
  }, [currency]);

  const submitLabel = editing ? "Guardar cambios" : isExpense ? "Guardar gasto" : "Guardar ingreso";

  function submit() {
    const local: Errors = {};
    if (amountCents === null || amountCents <= 0) local.amountCents = "Introduce un importe mayor que cero.";
    if (!categoryId) local.categoryId = "Elige una categoría.";
    if (!date) local.date = "Elige una fecha.";
    if (taxIncluded && taxCents !== null && amountCents !== null && taxCents > amountCents) {
      local.taxCents = "El IVA no puede ser mayor que el importe.";
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      if (local.taxCents) setMoreOpen(true);
      return;
    }
    const input = {
      kind,
      amountCents,
      currency,
      date,
      categoryId,
      accountId,
      merchant: merchant.trim() || null,
      note: note.trim() || null,
      paymentMethod: isExpense ? paymentMethod : null,
      taxCents: taxIncluded ? taxCents : null,
    };
    startTransition(async () => {
      const result = transaction
        ? await updateTransactionAction(transaction.id, input)
        : await createTransactionAction(input);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        if (result.fieldErrors && ("currency" in result.fieldErrors || "note" in result.fieldErrors || "taxCents" in result.fieldErrors)) {
          setMoreOpen(true);
        }
        toast.error(result.error);
        return;
      }
      const saved = result.data;
      const cat = findCategory(saved.categoryId, categories, saved.kind);
      toast.success(editing ? "Cambios guardados" : saved.kind === "expense" ? "Gasto guardado" : "Ingreso guardado", {
        description: `${formatMoney(saved.amountCents, saved.currency)} · ${saved.merchant || cat.name}`,
      });
      onSaved?.(saved);
      onClose();
      router.refresh();
    });
  }

  async function confirmDelete() {
    if (!transaction) return;
    setDeleting(true);
    const result = await deleteTransactionAction(transaction.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const snapshot = result.data;
    setConfirmOpen(false);
    onDeleted?.(snapshot);
    onClose();
    router.refresh();
    toast.success("Movimiento eliminado", {
      duration: 7000,
      action: {
        label: "Deshacer",
        onClick: () => {
          void restoreTransactionAction(snapshot).then((r) => {
            if (r.ok) {
              toast.success("Movimiento recuperado");
              router.refresh();
            } else {
              toast.error(r.error);
            }
          });
        },
      },
    });
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={pending ? () => {} : onClose}
        title={editing ? (isExpense ? "Editar gasto" : "Editar ingreso") : isExpense ? "Nuevo gasto" : "Nuevo ingreso"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {submitLabel}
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
          <SegmentedControl
            ariaLabel="Tipo de movimiento"
            fullWidth
            value={kind}
            onChange={changeKind}
            options={[
              { value: "expense", label: "Gasto" },
              { value: "income", label: "Ingreso" },
            ]}
          />

          {/* Importe protagonista */}
          <div className="flex flex-col items-center">
            <label htmlFor={ids.amount} className="sr-only">
              Importe
            </label>
            <AmountInput
              id={ids.amount}
              size="hero"
              currency={currency}
              valueCents={amountCents}
              onChangeCents={(c) => {
                setAmountCents(c);
                clearError("amountCents");
              }}
              data-autofocus={editing ? undefined : ""}
              aria-invalid={errors.amountCents ? true : undefined}
              aria-describedby={errors.amountCents ? `${ids.amount}-error` : undefined}
              className={cn(isExpense ? "text-fg" : "[&_input]:text-success-fg")}
            />
            {errors.amountCents && <FieldError id={`${ids.amount}-error`}>{errors.amountCents}</FieldError>}
            {transaction?.receiptId && (
              <Button
                variant="soft"
                size="sm"
                className="mt-2"
                leftIcon={<ReceiptText />}
                onClick={() => setReceiptOpen(true)}
              >
                Ver ticket
              </Button>
            )}
          </div>

          {accounts.length > 0 && (
            <Field label={isExpense ? "Sale de" : "Entra en"} error={errors.accountId}>
              <AccountSelect
                accounts={accounts}
                value={accountId}
                onChange={(account) => {
                  setAccountId(account?.id ?? null);
                  // El importe se apunta en la moneda de la cuenta: se ve en la cifra de arriba.
                  if (account) setCurrency(account.currency);
                  clearError("accountId");
                }}
              />
            </Field>
          )}

          {/* Categoría */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg" id={`${formId}-cat-label`}>
              Categoría
            </span>
            <CategoryPicker
              key={kind}
              categories={kindCategories}
              value={categoryId}
              onChange={(id) => {
                setCategoryId(id);
                clearError("categoryId");
              }}
              label={isExpense ? "Categoría del gasto" : "Categoría del ingreso"}
              invalid={Boolean(errors.categoryId)}
              describedBy={errors.categoryId ? ids.category : undefined}
            />
            {errors.categoryId && <FieldError id={ids.category}>{errors.categoryId}</FieldError>}
          </div>

          {/* Fecha */}
          <div className="flex flex-col gap-2">
            <label htmlFor={ids.date} className="text-sm font-medium text-fg">
              Fecha
            </label>
            <div className="flex items-center gap-2">
              <Chip selected={date === today} onClick={() => setDate(today)}>
                Hoy
              </Chip>
              <Chip selected={date === yesterday} onClick={() => setDate(yesterday)}>
                Ayer
              </Chip>
              <Input
                id={ids.date}
                type="date"
                value={date}
                required
                onChange={(e) => {
                  setDate(e.target.value);
                  clearError("date");
                }}
                aria-invalid={errors.date ? true : undefined}
                className="h-10 min-w-0 flex-1 rounded-pill px-3.5 text-sm"
              />
            </div>
            {errors.date && <FieldError>{errors.date}</FieldError>}
          </div>

          <Field label={isExpense ? "Comercio" : "Origen"} error={errors.merchant}>
            <Input
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              maxLength={120}
              autoComplete="off"
              enterKeyHint="done"
              placeholder={isExpense ? "Ej.: Mercadona" : "Ej.: nombre de la empresa"}
            />
          </Field>

          {isExpense && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-fg">Forma de pago</legend>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-6 sm:flex-wrap sm:px-6">
                {PAYMENT_METHODS.map((p) => (
                  <Chip
                    key={p.id}
                    selected={paymentMethod === p.id}
                    onClick={() => setPaymentMethod(paymentMethod === p.id ? null : p.id)}
                  >
                    {p.name}
                  </Chip>
                ))}
              </div>
            </fieldset>
          )}

          {/* Más opciones */}
          <div className="rounded-card bg-surface-sunken/60">
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls={`${formId}-more`}
              onClick={() => setMoreOpen((v) => !v)}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-card px-4 text-left text-sm font-medium text-fg-muted transition-colors hover:text-fg"
            >
              <span>
                Más opciones
                {!moreOpen && (currency !== baseCurrency || note || taxIncluded) && (
                  <span className="ml-1.5 text-fg-subtle">
                    · {[currency !== baseCurrency ? currency : null, note ? "nota" : null, taxIncluded ? "IVA" : null].filter(Boolean).join(", ")}
                  </span>
                )}
              </span>
              <ChevronDown
                aria-hidden
                className={cn("size-[18px] transition-transform duration-300 ease-out-expo", moreOpen && "rotate-180")}
              />
            </button>
            <AnimatePresence initial={false}>
              {moreOpen && (
                <motion.div
                  id={`${formId}-more`}
                  initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                  exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-4 px-4 pb-4 pt-1">
                    <Field label="Moneda" error={errors.currency} hint={accountId ? "Es la de la cuenta elegida." : undefined}>
                      <Select value={currency} disabled={accountId !== null} onChange={(e) => setCurrency(e.target.value)} className="bg-surface">
                        {currencies.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} · {c.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Nota" error={errors.note}>
                      <Textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        maxLength={500}
                        rows={2}
                        placeholder="Algo que quieras recordar"
                        className="min-h-20 bg-surface"
                      />
                    </Field>
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor={`${formId}-tax`} className="text-sm font-medium text-fg">
                          IVA incluido
                        </label>
                        <Switch
                          id={`${formId}-tax`}
                          checked={taxIncluded}
                          onCheckedChange={(v) => {
                            setTaxIncluded(v);
                            clearError("taxCents");
                          }}
                        />
                      </div>
                      {taxIncluded && (
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap gap-2" role="group" aria-label="Calcular el IVA según el tipo">
                            {TAX_RATES.map((rate) => (
                              <Chip
                                key={rate}
                                disabled={!amountCents}
                                selected={
                                  amountCents !== null &&
                                  taxCents === Math.round(amountCents - amountCents / (1 + rate / 100))
                                }
                                onClick={() => {
                                  if (!amountCents) return;
                                  setTaxCents(Math.round(amountCents - amountCents / (1 + rate / 100)));
                                  clearError("taxCents");
                                }}
                              >
                                {rate} %
                              </Chip>
                            ))}
                          </div>
                          <Field label="Importe del IVA" error={errors.taxCents}>
                            <AmountInput
                              currency={currency}
                              valueCents={taxCents}
                              onChangeCents={(c) => {
                                setTaxCents(c);
                                clearError("taxCents");
                              }}
                              className="bg-surface"
                            />
                          </Field>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {editing && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirmOpen(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              Eliminar movimiento
            </Button>
          )}
        </form>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="¿Eliminar este movimiento?"
        description="Desaparecerá de tus totales. Podrás deshacerlo durante unos segundos."
        confirmLabel="Eliminar"
      />

      {transaction?.receiptId && (
        <ReceiptViewer receiptId={transaction.receiptId} open={receiptOpen} onClose={() => setReceiptOpen(false)} />
      )}
    </>
  );
}
