"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, X } from "lucide-react";
import { CurrencyOptions } from "@/components/currency-options";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, FieldError, IconButton, Input, SegmentedControl, Select, Sheet, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { cn } from "@/lib/cn";
import { PAYMENT_METHODS, categoryName, findCategory, paymentMethodName, type Category } from "@/lib/categories";
import { formatDate } from "@/lib/dates";
import type { PaymentMethod, RuleCondition, RuleTextOperator, TransactionKind, TransactionRule } from "@/lib/db/schema";
import { formatMoney, rescaleCents } from "@/lib/money";
import { applyRuleToExistingAction, saveRuleAction, undoRuleRunAction } from "../actions";
import { TEXT_OPERATORS } from "../describe";
import { MAX_CONDITIONS } from "../limits";
import type { RuleDraftInput } from "../suggest";
import { tagsOf, type RulePreview, type TagOption } from "../types";
import { TagLine } from "./tag-dot";
import { TagPicker } from "./tag-picker";

export interface RuleSheetProps {
  open: boolean;
  onClose: () => void;
  /** Regla a cambiar. Si falta, se crea una nueva. */
  rule: TransactionRule | null;
  /** Con qué empieza una regla nueva (la que sale de un movimiento). */
  draft?: RuleDraftInput | null;
  /** Abre directamente en «Aplicar a los que ya tienes». */
  preview?: RulePreview | null;
  categories: Category[];
  tags: readonly TagOption[];
  accounts: readonly AccountOption[];
  baseCurrency: string;
}

type Step = { name: "form" } | { name: "apply"; ruleId: string; preview: RulePreview };

/**
 * Crear o cambiar una regla y, si cambiaría algo ya apuntado, decidir si se aplica también a eso.
 * Quien la usa le pone una `key` distinta en cada apertura para empezar de cero.
 */
export function RuleSheet(props: RuleSheetProps) {
  const { open, onClose, rule, preview } = props;
  const { t } = useI18n();
  const formId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(rule && preview ? { name: "apply", ruleId: rule.id, preview } : { name: "form" });
  const [pending, setPending] = useState(false);
  const applying = step.name === "apply";

  // Al pasar al segundo paso el botón que tenía el foco ya no existe: se lleva al contenido nuevo.
  const [startedAt] = useState(step.name);
  useEffect(() => {
    if (step.name !== startedAt) bodyRef.current?.focus();
  }, [step.name, startedAt]);

  return (
    <Sheet
      open={open}
      onClose={pending ? () => {} : onClose}
      title={applying ? t("¿Y los que ya tienes?", "What about existing ones?") : rule ? t("Editar regla", "Edit rule") : t("Nueva regla", "New rule")}
      footer={
        applying ? (
          <ApplyFooter ruleId={step.ruleId} count={step.preview.count} pending={pending} setPending={setPending} onClose={onClose} />
        ) : (
          <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
            {rule ? t("Guardar cambios", "Save changes") : t("Crear regla", "Create rule")}
          </Button>
        )
      }
    >
      <div ref={bodyRef} tabIndex={-1} className="focus-visible:outline-hidden">
        {applying ? (
          <ApplyStep {...props} preview={step.preview} />
        ) : (
          <RuleForm {...props} formId={formId} setPending={setPending} onSaved={(ruleId, next) => setStep({ name: "apply", ruleId, preview: next })} />
        )}
      </div>
    </Sheet>
  );
}

// ───────────────────────── Paso 1: la regla ─────────────────────────

/** Con clave propia: al quitar una condición del medio, las demás conservan lo escrito y el foco. */
type ConditionRow = { key: number; condition: RuleCondition };

const EMPTY_TEXT: RuleCondition = { field: "merchant", operator: "contains", value: "" };

function RuleForm({
  rule,
  draft,
  categories,
  tags,
  accounts,
  baseCurrency,
  formId,
  setPending,
  onSaved,
  onClose,
}: RuleSheetProps & { formId: string; setPending: (pending: boolean) => void; onSaved: (ruleId: string, preview: RulePreview) => void }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const initial = rule ?? draft;
  const [name, setName] = useState(initial?.name ?? "");
  const [match, setMatch] = useState(initial?.match ?? "all");
  const [rows, setRows] = useState<ConditionRow[]>(() => (initial?.conditions ?? [EMPTY_TEXT]).map((condition, key) => ({ key, condition })));
  const [nextKey, setNextKey] = useState(rows.length);
  const [categoryId, setCategoryId] = useState(initial?.actions.categoryId ?? null);
  const [tagIds, setTagIds] = useState<string[]>(initial?.actions.tagIds ?? []);
  const [merchant, setMerchant] = useState(initial?.actions.merchant ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const groups: { kind: TransactionKind; label: string }[] = [
    { kind: "expense", label: t("Gastos", "Expenses") },
    { kind: "income", label: t("Ingresos", "Income") },
  ];

  const change = (key: number, condition: RuleCondition) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { key, condition } : row)));
    setErrors({});
  };

  async function submit() {
    setPending(true);
    const result = await saveRuleAction(rule?.id ?? null, {
      name,
      match,
      conditions: rows.map((row) => row.condition),
      actions: { categoryId, tagIds, merchant: merchant.trim() || null },
    });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(result.error);
      return;
    }
    const { rule: saved, preview } = result.data;
    router.refresh();
    if (preview.count > 0) {
      onSaved(saved.id, preview);
      return;
    }
    toast.success(rule ? t("Regla guardada", "Rule saved") : t("Regla creada", "Rule created"), {
      description: saved.enabled ? t("Se aplicará a lo que apuntes a partir de ahora.", "It will apply to whatever you add from now on.") : t("Está en pausa: actívala cuando quieras.", "It's paused: turn it on whenever you like."),
    });
    onClose();
  }

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-7"
    >
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-3 font-display text-lg font-bold text-fg">{t("Cuando un movimiento…", "When a transaction…")}</legend>
        {rows.length > 1 && (
          <SegmentedControl
            ariaLabel={t("Qué condiciones tienen que cumplirse", "Which conditions must be met")}
            fullWidth
            value={match}
            onChange={setMatch}
            options={[
              { value: "all", label: t("Cumple todas", "Meets all") },
              { value: "any", label: t("Cumple cualquiera", "Meets any") },
            ]}
          />
        )}
        {rows.map(({ key, condition }, index) => (
          <ConditionFields
            key={key}
            condition={condition}
            index={index}
            error={errors[`conditions.${index}`] ?? errors[`conditions.${index}.value`]}
            onChange={(next) => change(key, next)}
            onRemove={
              rows.length > 1
                ? () => {
                    setRows((prev) => prev.filter((row) => row.key !== key));
                    setErrors({});
                  }
                : undefined
            }
            accounts={accounts}
            baseCurrency={baseCurrency}
          />
        ))}
        {errors.conditions && <FieldError>{errors.conditions}</FieldError>}
        {rows.length < MAX_CONDITIONS && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Plus />}
            className="self-start text-brand-fg"
            onClick={() => {
              setRows((prev) => [...prev, { key: nextKey, condition: EMPTY_TEXT }]);
              setNextKey((k) => k + 1);
            }}
          >
            {t("Añadir condición", "Add condition")}
          </Button>
        )}
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-5">
        <legend className="mb-3 font-display text-lg font-bold text-fg">{t("…ponle", "…set")}</legend>
        <Field label={t("Categoría", "Category")} error={errors["actions.categoryId"] ?? errors.categoryId}>
          <Select
            value={categoryId ?? ""}
            onChange={(e) => {
              setCategoryId(e.target.value || null);
              setErrors({});
            }}
          >
            <option value="">{t("No tocarla", "Leave as is")}</option>
            {groups.map((group) => (
              <optgroup key={group.kind} label={group.label}>
                {categories
                  .filter((c) => c.kind === group.kind)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {categoryName(c, lang)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-2">
          <span id={`${formId}-tags`} className="text-sm font-medium text-fg">
            {t("Etiquetas", "Tags")}
          </span>
          <TagPicker
            tags={tags}
            value={tagIds}
            onToggle={(id) => {
              setTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
              setErrors({});
            }}
            labelledBy={`${formId}-tags`}
          />
          {(errors["actions.tagIds"] ?? errors.tagIds) && <FieldError>{errors["actions.tagIds"] ?? errors.tagIds}</FieldError>}
        </div>
        <Field
          label={t("Nombre del comercio", "Merchant name")}
          hint={t("Opcional. Sustituye al que venga en el ticket o en el extracto; lo que escribas a mano no se cambia.", "Optional. Replaces the one on the receipt or statement; whatever you type yourself stays.")}
          error={errors["actions.merchant"]}
        >
          <Input
            value={merchant}
            onChange={(e) => {
              setMerchant(e.target.value);
              setErrors({});
            }}
            maxLength={120}
            autoComplete="off"
            placeholder={t("Ej.: Mercadona", "E.g. Tesco")}
          />
        </Field>
        {errors.actions && <FieldError>{errors.actions}</FieldError>}
      </fieldset>

      <Field label={t("Nombre de la regla (opcional)", "Rule name (optional)")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder={t("Ej.: La compra", "E.g. Groceries")} />
      </Field>
    </form>
  );
}

const FIELDS: readonly { id: RuleCondition["field"]; es: string; en: string }[] = [
  { id: "merchant", es: "Comercio", en: "Merchant" },
  { id: "note", es: "Nota", en: "Note" },
  { id: "amount", es: "Importe", en: "Amount" },
  { id: "kind", es: "Tipo", en: "Type" },
  { id: "account", es: "Cuenta", en: "Account" },
  { id: "paymentMethod", es: "Forma de pago", en: "Payment method" },
];

function emptyCondition(field: RuleCondition["field"], accounts: readonly AccountOption[], currency: string): RuleCondition {
  switch (field) {
    case "merchant":
    case "note":
      return { field, operator: "contains", value: "" };
    case "amount":
      return { field, minCents: null, maxCents: null, currency };
    case "kind":
      return { field, value: "expense" };
    case "account":
      return { field, value: accounts[0]?.id ?? "" };
    case "paymentMethod":
      return { field, value: "card" };
  }
}

function ConditionFields({
  condition,
  index,
  error,
  onChange,
  onRemove,
  accounts,
  baseCurrency,
}: {
  condition: RuleCondition;
  index: number;
  error?: string;
  onChange: (condition: RuleCondition) => void;
  onRemove?: () => void;
  accounts: readonly AccountOption[];
  baseCurrency: string;
}) {
  const { t, lang } = useI18n();
  const errorId = useId();
  const n = index + 1;
  // Sin cuentas no se ofrece esa condición, salvo que la regla ya la tenga.
  const fields = FIELDS.filter((f) => f.id !== "account" || accounts.length > 0 || condition.field === "account");
  const invalid = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? errorId : undefined };
  const currencies = [...new Set([baseCurrency, ...accounts.map((a) => a.currency)])];

  return (
    <div role="group" aria-label={t(`Condición ${n}`, `Condition ${n}`)} className="flex flex-col gap-2 rounded-card bg-surface-sunken/60 p-3">
      <div className="flex items-center gap-2">
        <Select
          aria-label={t(`Qué se mira en la condición ${n}`, `What condition ${n} checks`)}
          value={condition.field}
          onChange={(e) => {
            const field = FIELDS.find((f) => f.id === e.target.value)?.id;
            if (field) onChange(emptyCondition(field, accounts, baseCurrency));
          }}
          className="bg-surface font-medium"
        >
          {fields.map((f) => (
            <option key={f.id} value={f.id}>
              {t(f.es, f.en)}
            </option>
          ))}
        </Select>
        {onRemove && (
          <IconButton aria-label={t(`Quitar la condición ${n}`, `Remove condition ${n}`)} onClick={onRemove} className="shrink-0">
            <X />
          </IconButton>
        )}
      </div>

      {(condition.field === "merchant" || condition.field === "note") && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="sm:w-44 sm:shrink-0">
            <Select
              aria-label={t("Cómo se compara", "How to compare")}
              value={condition.operator}
              onChange={(e) => onChange({ ...condition, operator: e.target.value as RuleTextOperator })}
              className="bg-surface"
            >
              {TEXT_OPERATORS.map((o) => (
                <option key={o.id} value={o.id}>
                  {t(o.es, o.en)}
                </option>
              ))}
            </Select>
          </div>
          <Input
            aria-label={t("Texto", "Text")}
            value={condition.value}
            onChange={(e) => onChange({ ...condition, value: e.target.value })}
            maxLength={120}
            autoComplete="off"
            placeholder={condition.field === "merchant" ? t("Ej.: mercadona", "E.g. tesco") : t("Ej.: cumpleaños", "E.g. birthday")}
            className="bg-surface"
            {...invalid}
          />
        </div>
      )}

      {condition.field === "amount" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("Desde", "From")}>
              <AmountInput currency={condition.currency} valueCents={condition.minCents} onChangeCents={(minCents) => onChange({ ...condition, minCents })} className="bg-surface" {...invalid} />
            </Field>
            <Field label={t("Hasta", "To")}>
              <AmountInput currency={condition.currency} valueCents={condition.maxCents} onChangeCents={(maxCents) => onChange({ ...condition, maxCents })} className="bg-surface" {...invalid} />
            </Field>
          </div>
          {(currencies.length > 1 || condition.currency !== baseCurrency) && (
            <Select
              aria-label={t("Moneda", "Currency")}
              value={condition.currency}
              onChange={(e) => {
                const currency = e.target.value;
                const rescale = (cents: number | null) => rescaleCents(cents, condition.currency, currency);
                onChange({ ...condition, currency, minCents: rescale(condition.minCents), maxCents: rescale(condition.maxCents) });
              }}
              className="bg-surface"
            >
              <CurrencyOptions current={condition.currency} />
            </Select>
          )}
        </div>
      )}

      {condition.field === "kind" && (
        <Select aria-label={t("Tipo de movimiento", "Transaction type")} value={condition.value} onChange={(e) => onChange({ field: "kind", value: e.target.value as TransactionKind })} className="bg-surface">
          <option value="expense">{t("Es un gasto", "It's an expense")}</option>
          <option value="income">{t("Es un ingreso", "It's income")}</option>
        </Select>
      )}

      {condition.field === "account" && (
        <Select aria-label={t("Cuenta", "Account")} value={condition.value} onChange={(e) => onChange({ field: "account", value: e.target.value })} className="bg-surface" {...invalid}>
          {!accounts.some((a) => a.id === condition.value) && <option value={condition.value}>{t("Cuenta eliminada", "Deleted account")}</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      )}

      {condition.field === "paymentMethod" && (
        <Select
          aria-label={t("Forma de pago", "Payment method")}
          value={condition.value}
          onChange={(e) => onChange({ field: "paymentMethod", value: e.target.value as PaymentMethod })}
          className="bg-surface"
        >
          {PAYMENT_METHODS.map((p) => (
            <option key={p.id} value={p.id}>
              {paymentMethodName(p.id, lang)}
            </option>
          ))}
        </Select>
      )}

      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

// ───────────────────────── Paso 2: lo que ya hay ─────────────────────────

function ApplyStep({ preview, categories, tags }: { preview: RulePreview; categories: Category[]; tags: readonly TagOption[] }) {
  const { t, lang, locale } = useI18n();
  const { count, outranked, samples } = preview;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] leading-relaxed text-fg">
        {t(
          `La regla ya vale para lo nuevo. También cambiaría ${count === 1 ? "1 movimiento que ya tienes, aunque lo hayas clasificado a mano." : `${count} movimientos que ya tienes, incluidos los que hayas clasificado a mano.`}`,
          `The rule already works for new transactions. It would also change ${count === 1 ? "1 you already have, even if you sorted it yourself." : `${count} you already have, including any you sorted yourself.`}`,
        )}
      </p>
      <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface">
        {samples.map((s) => {
          const category = (id: string) => categoryName(findCategory(id, categories, s.kind), lang);
          const added = tagsOf(s.changes.tagIds, tags);
          const title = s.merchant ?? category(s.categoryId);
          return (
            <li key={s.id} className="flex items-start gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-fg">{s.changes.merchant ? <Change from={title} to={s.changes.merchant} /> : title}</span>
                {s.changes.categoryId && (
                  <span className="mt-0.5 block text-sm text-fg-muted">
                    <Change from={category(s.categoryId)} to={category(s.changes.categoryId)} />
                  </span>
                )}
                {added.length > 0 && <TagLine tags={added} className="mt-1" />}
              </span>
              <span className="shrink-0 text-right">
                <span className={cn("money block text-sm font-semibold", s.kind === "income" ? "text-income" : "text-expense")}>{formatMoney(s.kind === "income" ? s.amountCents : -s.amountCents, s.currency, { locale, signed: true })}</span>
                <span className="block text-xs text-fg-subtle">{formatDate(s.date, "medium", locale)}</span>
              </span>
            </li>
          );
        })}
        {count > samples.length && (
          <li className="px-4 py-3 text-sm text-fg-muted">{t(`Y ${count - samples.length} más`, `And ${count - samples.length} more`)}</li>
        )}
      </ul>
      {outranked > 0 && (
        <p className="text-sm text-fg-muted">
          {t(
            `Hay ${outranked} más que la cumplen, pero en ${outranked === 1 ? "él" : "ellos"} manda otra regla que va antes.`,
            `${outranked} more ${outranked === 1 ? "matches" : "match"} it, but another rule higher up takes priority there.`,
          )}
        </p>
      )}
      <p className="text-sm text-fg-muted">{t("Si no te convence, podrás deshacerlo.", "If you change your mind, you can undo it.")}</p>
    </div>
  );
}

function Change({ from, to }: { from: string; to: string }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5">
      <span className="truncate text-fg-subtle line-through decoration-1">{from}</span>
      <ArrowRight aria-hidden className="size-3.5 shrink-0 text-fg-subtle" />
      <span className="sr-only">{t("pasa a", "becomes")}</span>
      <span className="truncate font-medium text-fg">{to}</span>
    </span>
  );
}

function ApplyFooter({
  ruleId,
  count,
  pending,
  setPending,
  onClose,
}: {
  ruleId: string;
  count: number;
  pending: boolean;
  setPending: (pending: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const undo = useUndoRun();

  async function apply() {
    setPending(true);
    const result = await applyRuleToExistingAction(ruleId);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const run = result.data;
    toast.success(t(`${run.count} ${run.count === 1 ? "movimiento cambiado" : "movimientos cambiados"}`, `${run.count} ${run.count === 1 ? "transaction" : "transactions"} changed`), {
      action: { label: t("Deshacer", "Undo"), onClick: () => void undo(run.id) },
    });
    onClose();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" fullWidth loading={pending} onClick={() => void apply()}>
        {t(`Cambiar ${count === 1 ? "ese movimiento" : `los ${count}`}`, `Change ${count === 1 ? "that one" : `all ${count}`}`)}
      </Button>
      <Button variant="ghost" fullWidth disabled={pending} onClick={onClose}>
        {t("Solo a los nuevos", "Only new ones")}
      </Button>
    </div>
  );
}

/** Deshace la última regla aplicada a lo que ya había. Lo usan el aviso y la tarjeta de la página. */
export function useUndoRun(): (runId: string) => Promise<void> {
  const { t } = useI18n();
  const router = useRouter();
  return async (runId) => {
    const result = await undoRuleRunAction(runId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const { restored } = result.data;
    toast.success(t("Deshecho", "Undone"), {
      description: t(`${restored} ${restored === 1 ? "movimiento vuelve" : "movimientos vuelven"} a como ${restored === 1 ? "estaba" : "estaban"}.`, `${restored} ${restored === 1 ? "transaction is" : "transactions are"} back to how ${restored === 1 ? "it was" : "they were"}.`),
    });
    router.refresh();
  };
}
