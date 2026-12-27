"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Info, TrendingDown, TrendingUp } from "lucide-react";
import { CurrencyOptions } from "@/components/currency-options";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Field, Input, Select, Skeleton, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate, todayISO } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { formatMoney, formatPercent, formatPrice, formatUnits, rescaleCents } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import type { AssetKind, OpSide } from "@/lib/db/schema/investments";
import { addOperationAction, updateOperationAction } from "../actions";
import type { OperationView, PricePreview } from "../types";
import type { AssetSearchKind, AssetSearchResult } from "@/server/market/types";
import { pricePreviewUrl, usePricePreview } from "./data";

/** Resultado del buscador; un fondo se puede guardar como plan de pensiones. */
export type PickedAsset = Omit<AssetSearchResult, "kind"> & { kind: AssetSearchKind | "pension" };

export interface FormAsset {
  /** Activo ya guardado (aportación, venta, edición). */
  assetId?: string;
  /** Resultado de búsqueda (alta nueva). */
  search?: PickedAsset;
  provider: "coingecko" | "yahoo" | "manual";
  providerId: string;
  symbol: string;
  name: string;
  kind: AssetKind;
}

/** "0,0024" · "1.5" → número; null si no es válido. En inglés, "1,234.5" lleva la coma de miles. */
export function parseDecimal(text: string, lang: Lang = "es"): number | null {
  const s = text.trim().replace(/\s/g, "");
  if (!s) return null;
  const englishThousands = lang === "en" && /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s);
  const normalized = englishThousands ? s.replace(/,/g, "") : s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Formulario de operación con vista previa en vivo del precio de ese día,
 * las unidades resultantes y lo que valdrían hoy.
 */
export function OperationForm({
  formId,
  asset,
  side,
  baseCurrency,
  editing,
  onSubmittingChange,
  onDone,
}: {
  formId: string;
  asset: FormAsset;
  side: OpSide;
  baseCurrency: string;
  editing?: OperationView;
  onSubmittingChange?: (submitting: boolean) => void;
  onDone: (result: { assetId: string }) => void;
}) {
  const updateOperation = useAction(updateOperationAction);
  const addOperation = useAction(addOperationAction);
  const { t, lang } = useI18n();
  const today = todayISO();
  const uid = useId();
  const [amountCents, setAmountCents] = useState<number | null>(editing?.amountCents ?? null);
  const [currency, setCurrency] = useState(editing?.currency ?? baseCurrency);
  const [date, setDate] = useState(editing?.date ?? today);
  // Al editar se parte de las unidades y el importe guardados para no alterarlos sin querer.
  const [unitsMode, setUnitsMode] = useState(Boolean(editing) && asset.provider !== "manual");
  const [unitsText, setUnitsText] = useState(editing ? String(editing.units).replace(".", t(",", ".")) : "");
  const [feeOpen, setFeeOpen] = useState(Boolean(editing?.feeCents));
  const [feeCents, setFeeCents] = useState<number | null>(editing?.feeCents || null);
  const [manualPrice, setManualPrice] = useState("");
  const [needsManualPrice, setNeedsManualPrice] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const isManual = asset.provider === "manual";
  const units = unitsMode ? parseDecimal(unitsText, lang) : null;
  const unitPrice = parseDecimal(manualPrice, lang);

  const previewInput = useDebounced(
    { amountCents: unitsMode ? null : amountCents, units, date, currency, feeCents },
    350,
  );
  const previewUrl =
    !isManual && (previewInput.amountCents || previewInput.units) && previewInput.date
      ? pricePreviewUrl({ asset: { provider: asset.provider as "coingecko" | "yahoo", providerId: asset.providerId }, side, ...previewInput })
      : null;
  const preview = usePricePreview(previewUrl);
  const noMarketPrice = preview.error?.status === 404;
  const showManualPrice = needsManualPrice || noMarketPrice;

  const symbol = asset.symbol || asset.name;
  const isSell = side === "sell";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (unitsMode && units === null) next.units = t("Escribe las unidades, por ejemplo 0,0025.", "Enter the units, for example 0.0025.");
    if (!unitsMode && !amountCents) next.amountCents = isSell ? t("Indica cuánto has recibido.", "Enter how much you received.") : t("Indica cuánto has invertido.", "Enter how much you invested.");
    if (!date || date > today) next.date = t("Elige una fecha de hoy o anterior.", "Choose today’s date or earlier.");
    if (showManualPrice && unitPrice === null) next.unitPrice = t("Escribe el precio por unidad.", "Enter the price per unit.");
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    onSubmittingChange?.(true);
    const common = {
      date,
      currency,
      amountCents: amountCents ?? undefined,
      units: unitsMode ? (units ?? undefined) : undefined,
      unitPrice: showManualPrice ? (unitPrice ?? undefined) : undefined,
      feeCents: feeOpen ? (feeCents ?? 0) : 0,
    };
    let res: ActionResult<{ assetId: string }>;
    if (editing) {
      const r = await updateOperation(editing.id, {
        ...common,
        amountCents: unitsMode && !amountCents ? undefined : common.amountCents,
      });
      res = r.ok ? { ok: true, data: { assetId: asset.assetId ?? "" } } : r;
    } else {
      const r = await addOperation({
        ...(asset.assetId ? { assetId: asset.assetId } : { asset: asset.search }),
        side,
        ...common,
        amountCents: unitsMode && !amountCents ? undefined : common.amountCents,
      });
      res = r.ok ? { ok: true, data: { assetId: r.data.assetId } } : r;
    }
    setSubmitting(false);
    onSubmittingChange?.(false);
    if (!res.ok) {
      if (res.fieldErrors?.unitPrice) setNeedsManualPrice(true);
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    toast.success(editing ? t("Operación actualizada", "Transaction updated") : isSell ? t("Venta registrada", "Sale recorded") : t("Inversión guardada", "Investment saved"), {
      description: editing ? undefined : t(`${asset.name} ya está en tu cartera.`, `${asset.name} is now in your portfolio.`),
    });
    onDone(res.data);
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
      {!unitsMode && (
        <div className="flex flex-col items-center gap-1 pt-1">
          <label htmlFor={`${uid}-amount`} className="text-sm font-medium text-fg-muted">
            {isSell ? t("¿Cuánto has recibido?", "How much did you receive?") : t("¿Cuánto has invertido?", "How much did you invest?")}
          </label>
          <AmountInput
            id={`${uid}-amount`}
            size="hero"
            currency={currency}
            valueCents={amountCents}
            onChangeCents={setAmountCents}
            aria-invalid={errors.amountCents ? true : undefined}
            data-autofocus=""
          />
          {errors.amountCents && <p className="text-sm text-danger-fg">{errors.amountCents}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label={t("Moneda", "Currency")}>
          <Select
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setAmountCents((cents) => rescaleCents(cents, currency, e.target.value));
              setFeeCents((cents) => rescaleCents(cents, currency, e.target.value));
            }}
          >
            <CurrencyOptions current={currency} />
          </Select>
        </Field>
        <Field label={t("Fecha", "Date")} error={errors.date}>
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      </div>

      {!isManual && (
        <div className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
          <label htmlFor={`${uid}-units-switch`} className="text-[15px] font-medium text-fg">
            {isSell ? t("Sé cuántas unidades vendí", "I know how many units I sold") : t("Sé cuántas unidades compré", "I know how many units I bought")}
          </label>
          <Switch id={`${uid}-units-switch`} checked={unitsMode} onCheckedChange={setUnitsMode} />
        </div>
      )}

      {unitsMode && (
        <div className="flex flex-col gap-4">
          <Field
            label={t(`Unidades de ${symbol}`, `Units of ${symbol}`)}
            error={errors.units}
            hint={
              asset.kind === "crypto" || isManual
                ? undefined
                : t("Si ha habido un split desde la compra, escribe las unidades que tienes hoy.", "If there’s been a split since you bought, enter the units you have today.")
            }
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder={t("0,0025", "0.0025")}
              value={unitsText}
              onChange={(e) => setUnitsText(e.target.value.replace(/[^\d.,]/g, ""))}
              className="money text-lg"
              data-autofocus=""
            />
          </Field>
          <Field label={isSell ? t("Lo que recibiste (opcional)", "What you received (optional)") : t("Lo que pagaste (opcional)", "What you paid (optional)")} hint={t("Si lo dejas vacío lo calculamos con el precio de ese día.", "Leave it blank and we’ll work it out from that day’s price.")}>
            <AmountInput currency={currency} valueCents={amountCents} onChangeCents={setAmountCents} />
          </Field>
        </div>
      )}

      {feeOpen ? (
        <Field label={t("Comisión", "Fee")} error={errors.feeCents} hint={isSell ? t("Se descuenta de lo que recibes.", "Deducted from what you receive.") : t("Se descuenta de lo invertido antes de calcular las unidades.", "Deducted from the amount invested before working out the units.")}>
          <AmountInput currency={currency} valueCents={feeCents} onChangeCents={setFeeCents} />
        </Field>
      ) : (
        <button
          type="button"
          onClick={() => setFeeOpen(true)}
          className="-my-1 h-11 self-start rounded-pill px-3 text-sm font-medium text-brand-fg transition-colors hover:bg-brand-500/10"
        >
          {t("Añadir comisión", "Add fee")}
        </button>
      )}

      {showManualPrice && (
        <Field
          label={`${t("Precio por unidad", "Price per unit")}${preview.data?.priceCurrency ? ` (${preview.data.priceCurrency})` : ""}`}
          error={errors.unitPrice}
          hint={t(
            "No tenemos el precio de mercado de ese día: escríbelo tal como aparece en tu extracto.",
            "We don’t have the market price for that day: enter it as shown on your statement.",
          )}
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder={t("67.240,50", "67,240.50")}
            value={manualPrice}
            onChange={(e) => setManualPrice(e.target.value.replace(/[^\d.,]/g, ""))}
            className="money"
          />
        </Field>
      )}

      {!isManual && (
        <PreviewCard
          loading={preview.isLoading || (previewUrl !== null && !preview.data && !preview.error)}
          idle={previewUrl === null}
          error={preview.error && !noMarketPrice ? preview.error.message || t("No hemos podido cargar los datos.", "We couldn’t load the data.") : null}
          noMarketPrice={noMarketPrice}
          data={preview.data ?? null}
          symbol={symbol}
          isSell={isSell}
        />
      )}
    </form>
  );
}

function PreviewCard({
  loading,
  idle,
  error,
  noMarketPrice,
  data,
  symbol,
  isSell,
}: {
  loading: boolean;
  idle: boolean;
  error: string | null;
  noMarketPrice: boolean;
  data: PricePreview | null;
  symbol: string;
  isSell: boolean;
}) {
  const { t, locale } = useI18n();
  let body;
  if (idle) {
    body = (
      <p className="flex items-start gap-2 text-sm text-fg-muted">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {isSell
          ? t("Escribe el importe y verás cuántas unidades vendiste y lo que valen hoy.", "Enter the amount to see how many units you sold and what they’re worth today.")
          : t("Escribe el importe y verás cuántas unidades recibiste y lo que valen hoy.", "Enter the amount to see how many units you got and what they’re worth today.")}
      </p>
    );
  } else if (noMarketPrice) {
    body = (
      <p className="text-sm text-fg-muted">
        {t(
          "No hay precio de mercado para ese día. Escribe el precio por unidad y lo calculamos.",
          "There’s no market price for that day. Enter the price per unit and we’ll work it out.",
        )}
      </p>
    );
  } else if (error) {
    body = <p className="text-sm text-danger-fg">{error}</p>;
  } else if (loading && !data) {
    body = (
      <div className="flex flex-col gap-2" aria-hidden>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    );
  } else if (data) {
    const up = (data.changeRatio ?? 0) >= 0;
    body = (
      <div className={cn("flex flex-col gap-1.5 transition-opacity", loading && "opacity-60")}>
        <p className="text-sm text-fg-muted">
          {t("El", "On")} {formatDate(data.date, "medium", locale)}, 1 <span className="font-mono text-[13px]">{symbol}</span> ={" "}
          <span className="money font-semibold text-fg">{formatPrice(data.unitPrice, data.priceCurrency, locale)}</span>
        </p>
        {data.units !== null && (
          <p className="text-[15px] text-fg">
            {isSell ? t("Vendiste", "You sold") : t("Recibiste", "You got")} ≈{" "}
            <span className="money text-lg font-bold">
              {formatUnits(data.units, locale)} <span className="font-mono text-sm font-semibold">{symbol}</span>
            </span>
            {data.amountCents !== null && (
              <span className="text-fg-muted"> · {formatMoney(data.amountCents, data.currency, { locale })}</span>
            )}
          </p>
        )}
        {!isSell && data.currentValueCents !== null && (
          <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-fg">
            {t("Hoy valdría", "Worth today")} <span className="money font-bold">{formatMoney(data.currentValueCents, data.currency, { locale })}</span>
            {data.changeRatio !== null && (
              <span className={cn("money inline-flex items-center gap-0.5 text-sm font-semibold", up ? "text-success-fg" : "text-danger-fg")}>
                {up ? <TrendingUp aria-hidden className="size-4" /> : <TrendingDown aria-hidden className="size-4" />}
                {formatPercent(data.changeRatio, { digits: 1, locale })}
              </span>
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <section aria-live="polite" aria-label={t("Vista previa", "Preview")} className="rounded-card border border-brand-500/25 bg-brand-500/6 p-4">
      {body}
    </section>
  );
}
