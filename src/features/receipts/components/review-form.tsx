"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, CircleAlert, CircleCheck, RotateCcw, Sparkles, ZoomIn } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { formatMonthLabel, isOtherMonth } from "@/features/transactions/period";
import { AmountInput, Button, Chip, Field, FieldError, Input, Sheet, Textarea } from "@/components/ui";
import { PAYMENT_METHODS } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { PaymentMethod } from "@/lib/db/schema";
import { todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { CategoryOption, ReviewValues, ScanData } from "../types";
import { CategoryPicker } from "./category-picker";

interface ReviewFormProps {
  data: ScanData;
  values: ReviewValues;
  onChange: (patch: Partial<ReviewValues>) => void;
  categories: CategoryOption[];
  accounts: AccountOption[];
  errors: Record<string, string>;
  saving: boolean;
  aiAvailable: boolean;
  aiBusy: boolean;
  onImproveWithAi: () => void;
  onSave: () => void;
  onRetake: () => void;
}

/** Marca discreta para los datos que el lector no tiene claros. */
function CheckThis({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-warning-fg">
      <CircleAlert aria-hidden className="size-3.5" />
      Revisa este dato
    </span>
  );
}

function Label2({ children, check }: { children: ReactNode; check: boolean }) {
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-2">
      {children}
      <CheckThis show={check} />
    </span>
  );
}

export function ReviewForm({
  data,
  values,
  onChange,
  categories,
  accounts,
  errors,
  saving,
  aiAvailable,
  aiBusy,
  onImproveWithAi,
  onSave,
  onRetake,
}: ReviewFormProps) {
  const reduced = useReducedMotion();
  const [zoom, setZoom] = useState(false);
  const categoryLabelId = useId();
  const amountId = useId();
  const { certainty, parsed } = data;
  const nothingRead = parsed.totalCents === null && parsed.date === null && parsed.merchant === null;
  const unsure = (c: string) => c !== "high";
  const allClear = !nothingRead && !unsure(certainty.total) && !unsure(certainty.date);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave();
  };

  return (
    <motion.form
      onSubmit={submit}
      noValidate
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col gap-6"
      aria-label="Revisa el gasto"
    >
      {/* Foto + resumen de la lectura */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setZoom(true)}
          className="group relative h-24 w-[72px] shrink-0 overflow-hidden rounded-2xl bg-surface-sunken shadow-e2 active:scale-[0.97]"
          aria-label="Ampliar la foto del ticket"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- URL blob: local. */}
          <img src={data.previewUrl} alt="" className="size-full object-cover" />
          <span className="absolute inset-0 flex items-end justify-end bg-gradient-to-t from-black/35 to-transparent p-1.5 opacity-90">
            <ZoomIn aria-hidden className="size-4 text-white" />
          </span>
        </button>
        <div className="min-w-0" aria-live="polite">
          {nothingRead ? (
            <>
              <p className="font-display text-lg font-bold leading-tight text-fg">No hemos podido leer este ticket</p>
              <p className="mt-1 text-sm text-fg-muted">Escribe el importe y lo guardamos con la foto adjunta.</p>
            </>
          ) : allClear ? (
            <>
              <p className="flex items-center gap-1.5 font-display text-lg font-bold leading-tight text-fg">
                <CircleCheck aria-hidden className="size-5 text-success-fg" />
                Ticket leído
              </p>
              <p className="mt-1 text-sm text-fg-muted">Comprueba los datos y guárdalo.</p>
            </>
          ) : (
            <>
              <p className="font-display text-lg font-bold leading-tight text-fg">Casi listo</p>
              <p className="mt-1 text-sm text-fg-muted">Revisa los datos marcados antes de guardar.</p>
            </>
          )}
          {data.engine === "claude" && (
            <p className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-fg">
              <Sparkles aria-hidden className="size-3.5" />
              Leído con IA
            </p>
          )}
        </div>
      </div>

      {/* Importe: la cifra protagonista */}
      <div className="rounded-blob bg-surface-sunken/70 px-4 pb-3 pt-4 text-center">
        <label htmlFor={amountId} className="text-sm font-medium text-fg-muted">
          <Label2 check={unsure(certainty.total) && !nothingRead}>Importe total</Label2>
        </label>
        <AmountInput
          id={amountId}
          size="hero"
          valueCents={values.amountCents}
          onChangeCents={(amountCents) => onChange({ amountCents })}
          currency={values.currency}
          aria-invalid={errors.amountCents ? true : undefined}
          aria-describedby={errors.amountCents ? `${amountId}-error` : undefined}
          autoFocus={nothingRead}
        />
        {errors.amountCents && (
          <FieldError id={`${amountId}-error`} className="justify-center">
            {errors.amountCents}
          </FieldError>
        )}
        {values.currency !== "EUR" && <p className="text-[13px] text-fg-subtle">Moneda: {values.currency}</p>}
      </div>

      {aiAvailable && data.engine !== "claude" && (
        <Button
          type="button"
          variant="soft"
          leftIcon={<Sparkles aria-hidden />}
          onClick={onImproveWithAi}
          loading={aiBusy}
          disabled={saving}
        >
          Mejorar con IA
        </Button>
      )}

      {accounts.length > 0 && (
        <Field label="Sale de" error={errors.accountId}>
          <AccountSelect
            accounts={accounts}
            value={values.accountId}
            onChange={(account) => onChange(account ? { accountId: account.id, currency: account.currency } : { accountId: null })}
          />
        </Field>
      )}

      <Field label={<Label2 check={unsure(certainty.merchant) && !nothingRead}>Comercio</Label2>} error={errors.merchant}>
        <Input
          value={values.merchant}
          onChange={(e) => onChange({ merchant: e.target.value })}
          placeholder="Nombre del comercio"
          maxLength={120}
          autoComplete="off"
          autoCapitalize="words"
        />
      </Field>

      <Field label={<Label2 check={unsure(certainty.date)}>Fecha</Label2>} error={errors.date}>
        <Input type="date" value={values.date} max={todayISO()} onChange={(e) => onChange({ date: e.target.value })} required />
      </Field>
      {isOtherMonth(values.date, todayISO()) && (
        <div role="status" className="-mt-2 rounded-card border border-warning/30 bg-warning/8 p-3.5 text-sm leading-snug text-fg-muted">
          <p>
            El ticket es de <strong className="font-semibold text-fg">{formatMonthLabel(values.date.slice(0, 7))}</strong>: el
            gasto contará en ese mes, no en el actual.
          </p>
          <button
            type="button"
            onClick={() => onChange({ date: todayISO() })}
            className="mt-1 inline-flex min-h-11 items-center font-semibold text-brand-fg hover:underline"
          >
            Usar la fecha de hoy
          </button>
        </div>
      )}

      <div>
        <p id={categoryLabelId} className="mb-2 text-sm font-medium text-fg">
          <Label2 check={unsure(certainty.category)}>Categoría</Label2>
        </p>
        <CategoryPicker
          categories={categories}
          value={values.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
          labelledBy={categoryLabelId}
        />
        {errors.categoryId && <FieldError>{errors.categoryId}</FieldError>}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-fg">Forma de pago</legend>
        <div className="flex flex-wrap gap-2">
          {PAYMENT_METHODS.map((m) => (
            <Chip
              key={m.id}
              selected={values.paymentMethod === m.id}
              aria-pressed={values.paymentMethod === m.id}
              onClick={() => onChange({ paymentMethod: values.paymentMethod === m.id ? null : (m.id as PaymentMethod) })}
            >
              {m.name}
            </Chip>
          ))}
        </div>
      </fieldset>

      <Field
        label="IVA incluido"
        hint={values.taxCents !== null && values.amountCents ? `Sobre un total de ${formatMoney(values.amountCents, values.currency)}` : "Opcional"}
        error={errors.taxCents}
      >
        <AmountInput valueCents={values.taxCents} onChangeCents={(taxCents) => onChange({ taxCents })} currency={values.currency} />
      </Field>

      <Field label="Nota" hint="Opcional" error={errors.note}>
        <Textarea value={values.note} onChange={(e) => onChange({ note: e.target.value })} maxLength={500} rows={2} placeholder="Comida con el equipo, regalo…" />
      </Field>

      {parsed.items.length > 0 && (
        <details className="group rounded-[20px] border border-line bg-surface px-4 py-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium text-fg-muted">
            Líneas detectadas ({parsed.items.length})
            <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mb-2 divide-y divide-line text-sm">
            {parsed.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate text-fg-muted">{item.description}</span>
                {item.amountCents !== null && <span className="money shrink-0 text-fg">{formatMoney(item.amountCents, values.currency)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {errors._ && (
        <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {errors._}
        </p>
      )}

      {/*
        Acciones fijas en móvil, por encima de la barra de pestañas flotante: su botón
        central "+" sobresale 28 px + 5 px de anillo, así que el hueco inferior es
        --tabbar-h + área segura + 52 px (≈ 13 px de aire sobre el "+"). Desde `sm`
        van en el flujo normal al final del formulario.
      */}
      <div
        className={cn(
          "glass sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+52px)] z-10 -mx-2 flex flex-row-reverse items-center gap-2 rounded-[26px] p-2 shadow-e3",
          "sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none",
        )}
      >
        <Button type="submit" size="lg" loading={saving} className="min-w-0 flex-1 shadow-glow">
          Guardar gasto
        </Button>
        <Button type="button" variant="secondary" size="lg" leftIcon={<RotateCcw aria-hidden />} onClick={onRetake} disabled={saving} className="shrink-0 px-4 sm:px-6">
          Repetir foto
        </Button>
      </div>

      <Sheet open={zoom} onClose={() => setZoom(false)} title="Foto del ticket" size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element -- URL blob: local. */}
        <img src={data.previewUrl} alt="Foto del ticket a tamaño completo" className="mx-auto max-h-[75vh] w-auto rounded-2xl" />
      </Sheet>
    </motion.form>
  );
}
