"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ReceiptText, Trash2, Wand2 } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { CurrencyOptions } from "@/components/currency-options";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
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
import { applyRules } from "@/features/rules/apply";
import { TagPicker } from "@/features/rules/components/tag-picker";
import { ruleTitle } from "@/features/rules/describe";
import { shouldOfferRule } from "@/features/rules/suggest";
import type { TagOption } from "@/features/rules/types";
import { createSharedTransactionAction, deleteSharedTransactionAction, updateSharedTransactionAction } from "@/features/accounts/sharing-actions";
import { PAYMENT_METHODS, categoryName, findCategory, paymentMethodName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { addDays, currentTimeOn, todayISO } from "@/lib/dates";
import type { PaymentMethod, TransactionKind, TransactionRule } from "@/lib/db/schema";
import { formatMoney, rescaleCents } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { createTransactionAction, deleteTransactionAction, restoreTransactionAction, updateTransactionAction } from "../actions";
import type { TransactionDTO } from "../types";
import { CategoryPicker } from "./category-picker";
import { ReceiptViewer } from "./receipt-viewer";
import { PurchaseTimeField } from "./time-field";

export interface TransactionFormSheetProps {
  open: boolean;
  onClose: () => void;
  /** Movimiento a editar. Si falta, el formulario crea uno nuevo. */
  transaction?: TransactionDTO | null;
  /** Movimiento nuevo que ya viene relleno (un pago con el móvil) y cómo se guarda. Sin propuestas de las reglas: ya las trae. */
  draft?: { values: Omit<TransactionDTO, "id" | "receiptId" | "createdBy">; save: (input: unknown) => Promise<ActionResult<TransactionDTO>> } | null;
  /** Tipo inicial para un movimiento nuevo. */
  defaultKind?: TransactionKind;
  /** Fecha inicial de un movimiento nuevo; si falta, hoy. */
  defaultDate?: string;
  /** Todas las categorías del usuario (`getUserCategories`). */
  categories: Category[];
  /** Cuentas de la persona. Sin ninguna, el formulario no habla de cuentas. */
  accounts?: readonly AccountOption[];
  /** Etiquetas de la persona. Sin pasarlas, el formulario no habla de etiquetas. */
  tags?: readonly TagOption[];
  /** Reglas de la persona: a un movimiento nuevo le proponen categoría y etiquetas. */
  rules?: readonly TransactionRule[];
  /** Cuenta inicial de un movimiento nuevo; si falta o no existe, la principal. */
  defaultAccountId?: string | null;
  /** Moneda base del usuario: la moneda por defecto del formulario. */
  baseCurrency: string;
  /**
   * Cuenta compartida (de otra persona) en la que se apunta. La cuenta y la moneda son fijas
   * (`baseCurrency` es la de la cuenta) y borrar no se puede deshacer.
   */
  sharedAccountId?: string;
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
const NO_RULES: readonly TransactionRule[] = [];

function TransactionFormSheetInner({
  open,
  onClose,
  transaction,
  draft,
  defaultKind = "expense",
  defaultDate,
  categories,
  accounts = [],
  tags,
  rules = NO_RULES,
  defaultAccountId,
  baseCurrency,
  sharedAccountId,
  onSaved,
  onDeleted,
}: TransactionFormSheetProps) {
  const updateSharedTransaction = useAction(updateSharedTransactionAction);
  const createSharedTransaction = useAction(createSharedTransactionAction);
  const updateTransaction = useAction(updateTransactionAction);
  const createTransaction = useAction(createTransactionAction);
  const deleteSharedTransaction = useAction(deleteSharedTransactionAction);
  const deleteTransaction = useAction(deleteTransactionAction);
  const restoreTransaction = useAction(restoreTransactionAction);
  const i18n = useI18n();
  const { t, locale, lang } = i18n;
  const router = useRouter();
  const reduced = useReducedMotion();
  const formId = useId();
  const editing = Boolean(transaction);
  /** Con qué se abre relleno: el movimiento que se edita o el que ya viene preparado. */
  const initial = transaction ?? draft?.values;

  const [kind, setKind] = useState<TransactionKind>(initial?.kind ?? defaultKind);
  const [amountCents, setAmountCents] = useState<number | null>(initial?.amountCents ?? null);
  /** Categoría elegida a mano. Sin ella, a un movimiento nuevo se le propone la de las reglas. */
  const [chosenCategory, setChosenCategory] = useState<string | null>(initial?.categoryId ?? null);
  /** Etiquetas puestas (true) o quitadas (false) a mano sobre las que ya tiene o ponen las reglas. */
  const [tagChanges, setTagChanges] = useState<Record<string, boolean>>({});
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? todayISO());
  // Hora puesta a mano o ya guardada. Sin ella, a un movimiento nuevo de hoy se le propone la de ahora.
  const [chosenTime, setChosenTime] = useState<string | null>(initial ? (initial.time ?? "") : null);
  const [openedAt] = useState(() => new Date());
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(initial?.paymentMethod ?? null);
  const [initialAccount] = useState(() =>
    initial
      ? accounts.find((a) => a.id === initial.accountId)
      : (accounts.find((a) => a.id === defaultAccountId) ?? defaultAccount(accounts)),
  );
  const [accountId, setAccountId] = useState<string | null>(initialAccount?.id ?? null);
  const [currency, setCurrency] = useState(initial?.currency ?? initialAccount?.currency ?? baseCurrency);
  const [note, setNote] = useState(initial?.note ?? "");
  const [taxIncluded, setTaxIncluded] = useState(initial?.taxCents != null);
  const [taxCents, setTaxCents] = useState<number | null>(initial?.taxCents ?? null);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(initial && (initial.note || initial.taxCents != null || initial.currency !== baseCurrency)),
  );
  const [errors, setErrors] = useState<Errors>({});

  function changeCurrency(next: string) {
    setCurrency(next);
    setAmountCents((cents) => rescaleCents(cents, currency, next));
    setTaxCents((cents) => rescaleCents(cents, currency, next));
  }

  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const kindCategories = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);
  const isExpense = kind === "expense";

  // Las reglas solo proponen en lo nuevo y propio: al editar, manda lo que ya hay.
  const suggestion = useMemo(
    () =>
      transaction || draft || sharedAccountId
        ? null
        : applyRules(rules, { kind, amountCents: amountCents ?? 0, currency, merchant, note, accountId, paymentMethod: isExpense ? paymentMethod : null }),
    [transaction, draft, sharedAccountId, rules, kind, amountCents, currency, merchant, note, accountId, isExpense, paymentMethod],
  );
  const ruleCategory = kindCategories.find((c) => c.id === suggestion?.changes.categoryId)?.id ?? null;
  const categoryId = chosenCategory ?? ruleCategory;
  const categoryRule = chosenCategory === null && ruleCategory ? rules.find((r) => r.id === suggestion?.by.category) : undefined;
  const baseTags = initial?.tagIds ?? suggestion?.changes.tagIds ?? [];
  const tagIds = [...baseTags.filter((id) => tagChanges[id] !== false), ...Object.keys(tagChanges).filter((id) => tagChanges[id] && !baseTags.includes(id))];

  const time = chosenTime ?? currentTimeOn(date, openedAt) ?? "";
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
    if (!categories.some((c) => c.id === chosenCategory && c.kind === next)) setChosenCategory(null);
    clearError("categoryId");
  };

  const titleOf = (rule: TransactionRule) => ruleTitle(rule, { categories, tags: tags ?? [], accounts }, i18n);

  const submitLabel = editing ? t("Guardar cambios", "Save changes") : isExpense ? t("Guardar gasto", "Save expense") : t("Guardar ingreso", "Save income");

  function submit() {
    const local: Errors = {};
    if (amountCents === null || amountCents <= 0) local.amountCents = t("Introduce un importe mayor que cero.", "Enter an amount greater than zero.");
    if (!categoryId) local.categoryId = t("Elige una categoría.", "Choose a category.");
    if (!date) local.date = t("Elige una fecha.", "Choose a date.");
    if (taxIncluded && taxCents !== null && amountCents !== null && taxCents > amountCents) {
      local.taxCents = t("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount.");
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
      time: isExpense || editing ? time || null : null,
      categoryId,
      accountId,
      merchant: merchant.trim() || null,
      note: note.trim() || null,
      paymentMethod: isExpense ? paymentMethod : null,
      taxCents: taxIncluded ? taxCents : null,
      // Sin la lista de etiquetas (otras pantallas), el servidor pone las de las reglas.
      ...(tags && !sharedAccountId ? { tagIds } : {}),
    };
    startTransition(async () => {
      const result = sharedAccountId
        ? transaction
          ? await updateSharedTransaction(sharedAccountId, transaction.id, input)
          : await createSharedTransaction(sharedAccountId, input)
        : transaction
          ? await updateTransaction(transaction.id, input)
          : await (draft?.save ?? createTransaction)(input);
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
      const offerRule = transaction && !sharedAccountId && shouldOfferRule(transaction, saved, rules);
      toast.success(editing ? t("Cambios guardados", "Changes saved") : saved.kind === "expense" ? t("Gasto guardado", "Expense saved") : t("Ingreso guardado", "Income saved"), {
        description: offerRule
          ? t(`¿Poner siempre «${categoryName(cat, lang)}» a ${saved.merchant}?`, `Always use “${categoryName(cat, lang)}” for ${saved.merchant}?`)
          : `${formatMoney(saved.amountCents, saved.currency, { locale })} · ${saved.merchant || categoryName(cat, lang)}`,
        action: offerRule
          ? { label: t("Crear regla", "Create rule"), onClick: () => router.push(`${routes.rules}?movimiento=${encodeURIComponent(saved.id)}`) }
          : undefined,
      });
      onSaved?.(saved);
      onClose();
      router.refresh();
    });
  }

  async function confirmDelete() {
    if (!transaction) return;
    setDeleting(true);
    if (sharedAccountId) {
      const removed = await deleteSharedTransaction(sharedAccountId, transaction.id);
      setDeleting(false);
      if (!removed.ok) {
        toast.error(removed.error);
        return;
      }
      setConfirmOpen(false);
      onClose();
      router.refresh();
      toast.success(t("Movimiento eliminado", "Transaction deleted"));
      return;
    }
    const result = await deleteTransaction(transaction.id);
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
    toast.success(t("Movimiento eliminado", "Transaction deleted"), {
      duration: 7000,
      action: {
        label: t("Deshacer", "Undo"),
        onClick: () => {
          void restoreTransaction(snapshot).then((r) => {
            if (r.ok) {
              toast.success(t("Movimiento recuperado", "Transaction restored"));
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
        title={editing ? (isExpense ? t("Editar gasto", "Edit expense") : t("Editar ingreso", "Edit income")) : isExpense ? t("Nuevo gasto", "New expense") : t("Nuevo ingreso", "New income")}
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
            ariaLabel={t("Tipo de movimiento", "Transaction type")}
            fullWidth
            value={kind}
            onChange={changeKind}
            options={[
              { value: "expense", label: t("Gasto", "Expense") },
              { value: "income", label: t("Ingreso", "Income") },
            ]}
          />

          {/* Importe protagonista */}
          <div className="flex flex-col items-center">
            <label htmlFor={ids.amount} className="sr-only">
              {t("Importe", "Amount")}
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
              data-autofocus={initial ? undefined : ""}
              aria-invalid={errors.amountCents ? true : undefined}
              aria-describedby={errors.amountCents ? `${ids.amount}-error` : undefined}
              className={isExpense ? "[&_input]:text-expense" : "[&_input]:text-income"}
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
                {t("Ver ticket", "View receipt")}
              </Button>
            )}
          </div>

          {accounts.length > 0 && (
            <Field label={isExpense ? t("Sale de", "Paid from") : t("Entra en", "Paid into")} error={errors.accountId}>
              <AccountSelect
                accounts={accounts}
                value={accountId}
                onChange={(account) => {
                  setAccountId(account?.id ?? null);
                  // El importe se apunta en la moneda de la cuenta: se ve en la cifra de arriba.
                  if (account) changeCurrency(account.currency);
                  clearError("accountId");
                }}
              />
            </Field>
          )}

          {/* Categoría */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg" id={`${formId}-cat-label`}>
              {t("Categoría", "Category")}
            </span>
            <CategoryPicker
              key={kind}
              categories={kindCategories}
              value={categoryId}
              onChange={(id) => {
                setChosenCategory(id);
                clearError("categoryId");
              }}
              label={isExpense ? t("Categoría del gasto", "Expense category") : t("Categoría del ingreso", "Income category")}
              invalid={Boolean(errors.categoryId)}
              describedBy={errors.categoryId ? ids.category : undefined}
            />
            {errors.categoryId && <FieldError id={ids.category}>{errors.categoryId}</FieldError>}
            {categoryRule && (
              <p aria-live="polite" className="flex items-start gap-1.5 text-sm text-fg-muted">
                <Wand2 aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {t("Puesta por tu regla", "Set by your rule")}: {titleOf(categoryRule)}
                </span>
              </p>
            )}
          </div>

          {/* Fecha */}
          <div className="flex flex-col gap-2">
            <label htmlFor={ids.date} className="text-sm font-medium text-fg">
              {t("Fecha", "Date")}
            </label>
            <div className="flex items-center gap-2">
              <Chip selected={date === today} onClick={() => setDate(today)}>
                {t("Hoy", "Today")}
              </Chip>
              <Chip selected={date === yesterday} onClick={() => setDate(yesterday)}>
                {t("Ayer", "Yesterday")}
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
                className="h-10! min-w-0 flex-1 rounded-pill! px-3.5! text-sm"
              />
            </div>
            {errors.date && <FieldError>{errors.date}</FieldError>}
          </div>

          {isExpense && (
            <PurchaseTimeField
              value={time}
              onChange={(value) => {
                setChosenTime(value);
                clearError("time");
              }}
              emptyHint={t("Opcional", "Optional")}
              error={errors.time}
            />
          )}

          <Field label={isExpense ? t("Comercio", "Merchant") : t("Origen", "Source")} error={errors.merchant}>
            <Input
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              maxLength={120}
              autoComplete="off"
              enterKeyHint="done"
              placeholder={isExpense ? t("Ej.: Mercadona", "E.g. Tesco") : t("Ej.: nombre de la empresa", "E.g. your employer")}
            />
          </Field>

          {isExpense && (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-fg">{t("Forma de pago", "Payment method")}</legend>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-6 sm:flex-wrap sm:px-6">
                {PAYMENT_METHODS.map((p) => (
                  <Chip
                    key={p.id}
                    selected={paymentMethod === p.id}
                    onClick={() => setPaymentMethod(paymentMethod === p.id ? null : p.id)}
                  >
                    {paymentMethodName(p.id, lang)}
                  </Chip>
                ))}
              </div>
            </fieldset>
          )}

          {tags && !sharedAccountId && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg" id={`${formId}-tags-label`}>
                {t("Etiquetas", "Tags")}
              </span>
              <TagPicker
                tags={tags}
                value={tagIds}
                onToggle={(id) => setTagChanges((prev) => ({ ...prev, [id]: !tagIds.includes(id) }))}
                labelledBy={`${formId}-tags-label`}
              />
              {errors.tagIds && <FieldError>{errors.tagIds}</FieldError>}
            </div>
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
                {t("Más opciones", "More options")}
                {!moreOpen && (currency !== baseCurrency || note || taxIncluded) && (
                  <span className="ml-1.5 text-fg-subtle">
                    · {[currency !== baseCurrency ? currency : null, note ? t("nota", "note") : null, taxIncluded ? t("IVA", "VAT") : null].filter(Boolean).join(", ")}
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
                    <Field label={t("Moneda", "Currency")} error={errors.currency} hint={accountId || sharedAccountId ? t("Es la de la cuenta.", "Set by the account.") : undefined}>
                      <Select value={currency} disabled={accountId !== null || sharedAccountId !== undefined} onChange={(e) => changeCurrency(e.target.value)} className="bg-surface">
                        <CurrencyOptions current={currency} />
                      </Select>
                    </Field>
                    <Field label={t("Nota", "Note")} error={errors.note}>
                      <Textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        maxLength={500}
                        rows={2}
                        placeholder={t("Algo que quieras recordar", "Anything you want to remember")}
                        className="min-h-20 bg-surface"
                      />
                    </Field>
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor={`${formId}-tax`} className="text-sm font-medium text-fg">
                          {t("IVA incluido", "VAT included")}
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
                          <div className="flex flex-wrap gap-2" role="group" aria-label={t("Calcular el IVA según el tipo", "Work out VAT by rate")}>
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
                                {t(`${rate} %`, `${rate}%`)}
                              </Chip>
                            ))}
                          </div>
                          <Field label={t("Importe del IVA", "VAT amount")} error={errors.taxCents}>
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
              variant="ghost-danger"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirmOpen(true)}
              className="self-center"
            >
              {t("Eliminar movimiento", "Delete transaction")}
            </Button>
          )}
        </form>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmDelete}
        loading={deleting}
        title={t("¿Eliminar este movimiento?", "Delete this transaction?")}
        description={
          sharedAccountId
            ? t("Desaparecerá para todas las personas de la cuenta. No se puede deshacer.", "It will disappear for everyone on the account. This can't be undone.")
            : t("Desaparecerá de tus totales. Podrás deshacerlo durante unos segundos.", "It will disappear from your totals. You'll have a few seconds to undo it.")
        }
        confirmLabel={t("Eliminar", "Delete")}
      />

      {transaction?.receiptId && (
        <ReceiptViewer receiptId={transaction.receiptId} open={receiptOpen} onClose={() => setReceiptOpen(false)} />
      )}
    </>
  );
}
