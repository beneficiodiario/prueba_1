"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Info, TrendingDown, TrendingUp } from "lucide-react";
import { AmountInput, Field, Input, Select, Skeleton, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES, formatMoney, formatPercent, formatPrice, formatUnits } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import type { AssetKind, OpSide } from "@/lib/db/schema/investments";
import { addOperationAction, updateOperationAction } from "../actions";
import type { OperationView, PricePreview } from "../types";
import type { AssetSearchResult } from "@/server/market/types";
import { pricePreviewUrl, usePricePreview } from "./data";

export interface FormAsset {
  /** Activo ya guardado (aportación, venta, edición). */
  assetId?: string;
  /** Resultado de búsqueda (alta nueva). */
  search?: AssetSearchResult;
  provider: "coingecko" | "yahoo" | "manual";
  providerId: string;
  symbol: string;
  name: string;
  kind: AssetKind;
}

/** "0,0024" · "1.5" → número; null si no es válido. */
export function parseDecimal(text: string): number | null {
  const s = text.trim().replace(/\s/g, "");
  if (!s) return null;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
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
  const today = todayISO();
  const uid = useId();
  const [amountCents, setAmountCents] = useState<number | null>(editing?.amountCents ?? null);
  const [currency, setCurrency] = useState(editing?.currency ?? baseCurrency);
  const [date, setDate] = useState(editing?.date ?? today);
  // Al editar se parte de las unidades y el importe guardados para no alterarlos sin querer.
  const [unitsMode, setUnitsMode] = useState(Boolean(editing) && asset.provider !== "manual");
  const [unitsText, setUnitsText] = useState(editing ? String(editing.units).replace(".", ",") : "");
  const [feeOpen, setFeeOpen] = useState(Boolean(editing?.feeCents));
  const [feeCents, setFeeCents] = useState<number | null>(editing?.feeCents || null);
  const [manualPrice, setManualPrice] = useState("");
  const [needsManualPrice, setNeedsManualPrice] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const isManual = asset.provider === "manual";
  const units = unitsMode ? parseDecimal(unitsText) : null;
  const unitPrice = parseDecimal(manualPrice);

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
    if (unitsMode && units === null) next.units = "Escribe las unidades, por ejemplo 0,0025.";
    if (!unitsMode && !amountCents) next.amountCents = isSell ? "Indica cuánto has recibido." : "Indica cuánto has invertido.";
    if (!date || date > today) next.date = "Elige una fecha de hoy o anterior.";
    if (showManualPrice && unitPrice === null) next.unitPrice = "Escribe el precio por unidad.";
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
      const r = await updateOperationAction(editing.id, {
        ...common,
        amountCents: unitsMode && !amountCents ? undefined : common.amountCents,
      });
      res = r.ok ? { ok: true, data: { assetId: asset.assetId ?? "" } } : r;
    } else {
      const r = await addOperationAction({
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
    toast.success(editing ? "Operación actualizada" : isSell ? "Venta registrada" : "Inversión guardada", {
      description: editing ? undefined : `${asset.name} ya está en tu cartera.`,
    });
    onDone(res.data);
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
      {!unitsMode && (
        <div className="flex flex-col items-center gap-1 pt-1">
          <label htmlFor={`${uid}-amount`} className="text-sm font-medium text-fg-muted">
            {isSell ? "¿Cuánto has recibido?" : "¿Cuánto has invertido?"}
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

      <div className="grid grid-cols-2 gap-3">
        <Field label="Moneda">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fecha" error={errors.date}>
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      </div>

      {!isManual && (
        <div className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
          <label htmlFor={`${uid}-units-switch`} className="text-[15px] font-medium text-fg">
            {isSell ? "Sé cuántas unidades vendí" : "Sé cuántas unidades compré"}
          </label>
          <Switch id={`${uid}-units-switch`} checked={unitsMode} onCheckedChange={setUnitsMode} />
        </div>
      )}

      {unitsMode && (
        <div className="flex flex-col gap-4">
          <Field
            label={`Unidades de ${symbol}`}
            error={errors.units}
            hint={
              asset.kind === "crypto" || isManual
                ? undefined
                : "Si ha habido un split desde la compra, escribe las unidades que tienes hoy."
            }
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,0025"
              value={unitsText}
              onChange={(e) => setUnitsText(e.target.value.replace(/[^\d.,]/g, ""))}
              className="money text-lg"
              data-autofocus=""
            />
          </Field>
          <Field label={isSell ? "Lo que recibiste (opcional)" : "Lo que pagaste (opcional)"} hint="Si lo dejas vacío lo calculamos con el precio de ese día.">
            <AmountInput currency={currency} valueCents={amountCents} onChangeCents={setAmountCents} />
          </Field>
        </div>
      )}

      {feeOpen ? (
        <Field label="Comisión" error={errors.feeCents} hint={isSell ? "Se descuenta de lo que recibes." : "Se descuenta de lo invertido antes de calcular las unidades."}>
          <AmountInput currency={currency} valueCents={feeCents} onChangeCents={setFeeCents} />
        </Field>
      ) : (
        <button
          type="button"
          onClick={() => setFeeOpen(true)}
          className="-my-1 h-11 self-start rounded-pill px-3 text-sm font-medium text-brand-fg transition-colors hover:bg-brand-500/10"
        >
          Añadir comisión
        </button>
      )}

      {showManualPrice && (
        <Field
          label={`Precio por unidad${preview.data?.priceCurrency ? ` (${preview.data.priceCurrency})` : ""}`}
          error={errors.unitPrice}
          hint="No tenemos el precio de mercado de ese día: escríbelo tal como aparece en tu extracto."
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="67.240,50"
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
          error={preview.error && !noMarketPrice ? preview.error.message : null}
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
  let body;
  if (idle) {
    body = (
      <p className="flex items-start gap-2 text-sm text-fg-muted">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        Escribe el importe y verás cuántas unidades {isSell ? "vendiste" : "recibiste"} y lo que valen hoy.
      </p>
    );
  } else if (noMarketPrice) {
    body = <p className="text-sm text-fg-muted">No hay precio de mercado para ese día. Escribe el precio por unidad y lo calculamos.</p>;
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
          El {formatDate(data.date)}, 1 <span className="font-mono text-[13px]">{symbol}</span> ={" "}
          <span className="money font-semibold text-fg">{formatPrice(data.unitPrice, data.priceCurrency)}</span>
        </p>
        {data.units !== null && (
          <p className="text-[15px] text-fg">
            {isSell ? "Vendiste" : "Recibiste"} ≈{" "}
            <span className="money text-lg font-bold">
              {formatUnits(data.units)} <span className="font-mono text-sm font-semibold">{symbol}</span>
            </span>
            {data.amountCents !== null && (
              <span className="text-fg-muted"> · {formatMoney(data.amountCents, data.currency)}</span>
            )}
          </p>
        )}
        {!isSell && data.currentValueCents !== null && (
          <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-fg">
            Hoy valdría <span className="money font-bold">{formatMoney(data.currentValueCents, data.currency)}</span>
            {data.changeRatio !== null && (
              <span className={cn("money inline-flex items-center gap-0.5 text-sm font-semibold", up ? "text-success-fg" : "text-danger-fg")}>
                {up ? <TrendingUp aria-hidden className="size-4" /> : <TrendingDown aria-hidden className="size-4" />}
                {formatPercent(data.changeRatio, { digits: 1 })}
              </span>
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <section aria-live="polite" aria-label="Vista previa" className="rounded-card border border-brand-500/25 bg-brand-500/6 p-4">
      {body}
    </section>
  );
}
