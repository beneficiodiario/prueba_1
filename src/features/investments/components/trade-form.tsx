"use client";

import { useState, type FormEvent } from "react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Field, Select, Switch, toast } from "@/components/ui";
import type { AssetDetails, OpClosing } from "@/lib/db/schema/investments";
import { todayISO } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { formatMoney, formatUnits, fromCents, rescaleCents, toCents } from "@/lib/money";
import { saveTradeAction } from "../actions";
import { exerciseCents, grossGrams, isLoan, isShort, openingSide, optionCashCents } from "../products";
import type { TradeInput } from "../products-service";
import type { OperationView } from "../types";
import { CurrencyAndDate, DecimalInput, FormNote, decimalText, useSubmit, type SheetFormProps } from "./form-bits";
import { parseDecimal } from "./operation-form";

export interface TradeFormProps extends SheetFormProps {
  asset: { id: string; quoteCurrency: string; details: AssetDetails };
  /** Unidades abiertas ahora (en negativo si es una opción vendida). */
  openUnits: number;
  /** Abrir (o ampliar) la posición o cerrarla. */
  opening: boolean;
  editing?: OperationView;
  baseCurrency: string;
  onDone: () => void;
}

type Closing = OpClosing | "market";

function closingOptions(details: AssetDetails, t: Translate): { value: Closing; label: string }[] {
  if (details.kind === "option") {
    return [
      { value: "market", label: isShort(details) ? t("La he recomprado", "I bought it back") : t("La he vendido", "I sold it") },
      { value: "expired", label: t("Ha vencido sin valor", "It expired worthless") },
      { value: "exercised", label: isShort(details) ? t("Me la han ejercido", "It was assigned") : t("La he ejercido", "I exercised it") },
    ];
  }
  if (!isLoan(details)) return [];
  return [
    { value: "repaid", label: t("Me han devuelto el capital", "The capital was paid back") },
    { value: "market", label: t("Lo he vendido a otra persona", "I sold it to someone else") },
    { value: "defaulted", label: t("Impago: doy por perdido el resto", "Default: I’m writing off the rest") },
  ];
}

/** Aportación o cierre de un activo con campos propios, y su corrección. */
export function TradeForm({ formId, asset, openUnits, opening, editing, baseCurrency, onSubmittingChange, onDone }: TradeFormProps) {
  const saveTrade = useAction(saveTradeAction);
  const { t, lang, locale } = useI18n();
  const { details, quoteCurrency } = asset;
  const option = details.kind === "option" ? details : null;
  const metal = details.kind === "metal" ? details : null;
  const loan = isLoan(details);
  const byUnits = details.kind === "pension" && details.byUnits;
  const comma = lang === "es";

  // Lo que se cuenta en cada tipo: contratos, gramos o participaciones (el capital va en dinero).
  const shownQuantity = (units: number) => (metal ? grossGrams(Math.abs(units), metal.purity) : Math.abs(units));
  const startUnits = editing ? editing.units : opening ? null : openUnits;
  const [quantityText, setQuantityText] = useState(startUnits === null || details.kind === "pension" ? "" : decimalText(shownQuantity(startUnits), comma));
  const [nominalCents, setNominalCents] = useState<number | null>(loan && startUnits !== null ? toCents(startUnits, quoteCurrency) : null);
  const [amountCents, setAmountCents] = useState<number | null>(editing ? editing.amountCents : loan && !opening ? toCents(openUnits, quoteCurrency) : null);
  const [currency, setCurrency] = useState(editing?.currency ?? (metal ? baseCurrency : quoteCurrency));
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [closing, setClosing] = useState<Closing>(editing ? (editing.closing ?? "market") : loan ? "repaid" : "market");
  const [premiumText, setPremiumText] = useState(option && editing && !editing.closing ? decimalText(editing.unitPrice / option.multiplier, comma) : "");
  const [priceText, setPriceText] = useState(byUnits && editing ? decimalText(editing.unitPrice, comma) : "");
  const [feeCents, setFeeCents] = useState<number | null>(editing?.feeCents || null);
  const [everything, setEverything] = useState(false);
  const { errors, submit } = useSubmit(onSubmittingChange);

  const side = opening ? openingSide(details) : openingSide(details) === "buy" ? "sell" : "buy";
  const quantity = parseDecimal(quantityText, lang);
  const premium = parseDecimal(premiumText, lang);
  const unitPrice = parseDecimal(priceText, lang);
  const byMarket = opening || closing === "market";
  const noFee = !byMarket;
  const total = option && byMarket && quantity && premium ? optionCashCents({ side, contracts: quantity, multiplier: option.multiplier, premium, feeCents: feeCents ?? 0, currency }) : null;
  const canBeZero = !opening && !byMarket;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const missingAmount = option && byMarket ? undefined : amountCents === null && !canBeZero ? t("Indica un importe.", "Enter an amount.") : undefined;
    const input: TradeInput = {
      side,
      date,
      feeCents: noFee ? 0 : (feeCents ?? 0),
      closing: byMarket ? null : (closing as OpClosing),
      ...(option && byMarket ? { premium: premium ?? undefined } : { amountCents: closing === "expired" ? 0 : (amountCents ?? 0) }),
      ...(metal ? { currency } : {}),
      ...(byUnits ? { unitPrice: unitPrice ?? undefined } : {}),
      quantity: loan ? (nominalCents ? fromCents(nominalCents, quoteCurrency) : undefined) : details.kind === "pension" ? (everything ? openUnits : undefined) : (quantity ?? undefined),
      note: editing?.note,
      premiumCents: editing && metal && opening && editing.amountCents === amountCents ? editing.premiumCents : undefined,
    };
    const saved = await submit(
      {
        date: !date || date > todayISO() ? t("Elige una fecha de hoy o anterior.", "Choose today’s date or earlier.") : undefined,
        quantity: (option || metal) && quantity === null ? (option ? t("Indica los contratos.", "Enter the contracts.") : t("Indica el peso.", "Enter the weight.")) : undefined,
        premium: option && byMarket && premium === null ? t("Indica la prima.", "Enter the premium.") : undefined,
        amountCents: missingAmount,
      },
      () => saveTrade(asset.id, editing?.id ?? null, input),
    );
    if (!saved) return;
    toast.success(editing ? t("Operación actualizada", "Transaction updated") : opening ? t("Aportación guardada", "Contribution saved") : t("Cierre guardado", "Closing saved"));
    onDone();
  };

  const amountLabel = opening
    ? details.kind === "pension"
      ? t("Cuánto has aportado", "How much you’ve contributed")
      : t("Cuánto pagaste", "What you paid")
    : option
      ? side === "sell"
        ? t("Dinero que recibiste, si se liquidó en efectivo", "Cash you received, if it was settled in cash")
        : t("Dinero que pagaste, si se liquidó en efectivo", "Cash you paid, if it was settled in cash")
      : closing === "defaulted"
        ? t("Cuánto has recuperado", "How much you recovered")
        : t("Cuánto has recibido", "How much you received");

  return (
    <form id={formId} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      {!opening && closingOptions(details, t).length > 0 && (
        <Field label={t("Qué ha pasado", "What happened")} error={errors.closing}>
          <Select
            value={closing}
            onChange={(e) => {
              const next = e.target.value as Closing;
              setClosing(next);
              // Un cierre sin precio parte de cero; una devolución, de lo que se prestó.
              if (!editing) setAmountCents(next === "repaid" ? nominalCents : next === "market" ? null : 0);
            }}
          >
            {closingOptions(details, t).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {option && (
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <Field label={t("Contratos", "Contracts")} error={errors.quantity}>
            <DecimalInput value={quantityText} onText={setQuantityText} inputMode="numeric" data-autofocus="" />
          </Field>
          {byMarket && (
            <Field label={t("Prima por unidad", "Premium per unit")} error={errors.premium}>
              <DecimalInput value={premiumText} onText={setPremiumText} placeholder={t("3,50", "3.50")} />
            </Field>
          )}
        </div>
      )}
      {metal && (
        <Field label={t("Peso en gramos", "Weight in grams")} error={errors.quantity}>
          <DecimalInput value={quantityText} onText={setQuantityText} data-autofocus="" />
        </Field>
      )}
      {loan && (!opening || details.kind === "fixed") && (
        <Field
          label={opening ? t("Cuánto devuelve al vencer (nominal)", "What it pays back at maturity (face value)") : t("Capital que se cierra", "Capital being closed")}
          error={errors.quantity}
          hint={opening ? t("Si lo dejas vacío, lo mismo que pagaste.", "Leave it blank if it’s the same as you paid.") : t(`Te queda ${formatMoney(toCents(openUnits, quoteCurrency), quoteCurrency, { locale })} pendiente.`, `You have ${formatMoney(toCents(openUnits, quoteCurrency), quoteCurrency, { locale })} outstanding.`)}
        >
          <AmountInput currency={quoteCurrency} valueCents={nominalCents} onChangeCents={setNominalCents} />
        </Field>
      )}
      {!(option && byMarket) && closing !== "expired" && (
        <Field
          label={amountLabel}
          error={errors.amountCents}
          hint={loan && !opening ? t("Solo el capital: los intereses se apuntan como cobro.", "Capital only: interest is recorded as a payment.") : undefined}
        >
          <AmountInput currency={currency} valueCents={amountCents} onChangeCents={setAmountCents} />
        </Field>
      )}
      {byUnits && (
        <Field label={t("Valor liquidativo de ese día", "Net asset value on that day")} error={errors.unitPrice} hint={t("Si lo dejas vacío usamos el último que apuntaste.", "Leave it blank and we’ll use the last one you entered.")}>
          <DecimalInput value={priceText} onText={setPriceText} placeholder={t("12,3456", "12.3456")} />
        </Field>
      )}
      {details.kind === "pension" && !opening && !editing && (
        <div className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
          <span className="text-[15px] font-medium text-fg">{t("Lo he rescatado todo", "I withdrew all of it")}</span>
          <Switch checked={everything} onCheckedChange={setEverything} aria-label={t("Lo he rescatado todo", "I withdrew all of it")} />
        </div>
      )}

      <CurrencyAndDate
        currency={currency}
        onCurrency={
          metal
            ? (next) => {
                setCurrency(next);
                setAmountCents((cents) => rescaleCents(cents, currency, next));
                setFeeCents((cents) => rescaleCents(cents, currency, next));
              }
            : undefined
        }
        date={date}
        onDate={setDate}
        error={errors.date}
      />
      {!noFee && (
        <Field label={t("Comisión (opcional)", "Fee (optional)")} error={errors.feeCents}>
          <AmountInput currency={currency} valueCents={feeCents} onChangeCents={setFeeCents} />
        </Field>
      )}

      {total !== null && (
        <p className="px-1 text-sm text-fg-muted" aria-live="polite">
          {side === "sell" ? t("Cobras", "You collect") : t("Pagas", "You pay")} <span className="money font-semibold text-fg">{formatMoney(total, currency, { locale })}</span>
        </p>
      )}
      {option && closing === "exercised" && !opening && quantity !== null && (
        <FormNote>
          {(() => {
            const units = formatUnits(quantity * option.multiplier, locale);
            const cost = formatMoney(exerciseCents(option, quantity, quoteCurrency), quoteCurrency, { locale });
            // Compra quien ejerce una call o a quien le ejercen una put.
            const buys = (option.type === "call") === (option.position === "long");
            return buys
              ? t(`Aquí solo se cierra la opción. Si recibiste el subyacente, añade aparte la compra de ${units} de ${option.underlying} por ${cost}.`, `This only closes the option. If you received the underlying, add the purchase of ${units} of ${option.underlying} for ${cost} separately.`)
              : t(`Aquí solo se cierra la opción. Si entregaste el subyacente, registra aparte la venta de ${units} de ${option.underlying} por ${cost}.`, `This only closes the option. If you delivered the underlying, record the sale of ${units} of ${option.underlying} for ${cost} separately.`);
          })()}
        </FormNote>
      )}
    </form>
  );
}
