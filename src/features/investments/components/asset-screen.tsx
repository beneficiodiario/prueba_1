"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ArrowDownLeft, ArrowUpRight, Ellipsis, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import {
  AmountInput,
  AnimatedNumber,
  Button,
  Card,
  ConfirmDialog,
  Delta,
  Field,
  IconButton,
  IconTile,
  Menu,
  Money,
  PageHeader,
  SegmentedControl,
  Sheet,
  toast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatPrice, formatUnits } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteOperationAction, updateManualPriceAction } from "../actions";
import { kindLabel, type OperationView, type Portfolio, type PositionView } from "../types";
import type { AssetKind, OpSide, PriceProvider } from "@/lib/db/schema/investments";
import { AssetLogo, LiveIndicator, MarketDisclaimer } from "./bits";
import { fetchJson, PORTFOLIO_REFRESH_MS, SUMMARY_URL } from "./data";
import { OperationForm, type FormAsset } from "./operation-form";
import { ValueChart } from "./value-chart";

export interface AssetScreenProps {
  asset: {
    id: string;
    name: string;
    symbol: string;
    kind: AssetKind;
    provider: PriceProvider;
    providerId: string;
    logoUrl: string | null;
    quoteCurrency: string;
  };
  position: PositionView;
  operations: OperationView[];
  baseCurrency: string;
}

type SheetState = { kind: "op"; side: OpSide; editing?: OperationView } | { kind: "manual" } | null;

export function AssetScreen({ asset, position: initialPosition, operations, baseCurrency }: AssetScreenProps) {
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const manual = asset.provider === "manual";
  const live = useSWR<Portfolio>(SUMMARY_URL, fetchJson, {
    refreshInterval: PORTFOLIO_REFRESH_MS,
    dedupingInterval: 10_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
  });
  const pos = live.data?.positions.find((p) => p.assetId === asset.id) ?? initialPosition;
  const [loadedAt] = useState(() => Date.now());
  const asOf = live.data?.asOf ?? pos.priceAsOf ?? loadedAt;

  const [sheet, setSheet] = useState<SheetState>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toDelete, setToDelete] = useState<OperationView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [chartMode, setChartMode] = useState<"value" | "price">("value");

  const formAsset: FormAsset = {
    assetId: asset.id,
    provider: asset.provider,
    providerId: asset.providerId,
    symbol: asset.symbol,
    name: asset.name,
    kind: asset.kind,
  };

  const refresh = async () => {
    setSheet(null);
    await live.mutate();
    router.refresh();
  };

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await deleteOperationAction(toDelete.id);
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setToDelete(null);
    if (res.data.assetDeleted) {
      toast.success(t("Inversión eliminada", "Investment deleted"));
      router.push(routes.investments);
      return;
    }
    toast.success(t("Operación eliminada", "Transaction deleted"));
    await refresh();
  }

  const sheetTitle =
    sheet?.kind === "manual"
      ? t("Actualizar valor", "Update value")
      : sheet?.kind === "op"
        ? sheet.editing
          ? t("Editar operación", "Edit transaction")
          : sheet.side === "sell"
            ? t("Registrar venta", "Record sale")
            : t("Añadir aportación", "Add contribution")
        : "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <PageHeader
        back={{ href: routes.investments, label: t("Inversiones", "Investments") }}
        title={
          <span className="flex items-center gap-3">
            <AssetLogo logoUrl={asset.logoUrl} kind={asset.kind} size="lg" />
            <span className="min-w-0">
              <span className="block truncate">{asset.name}</span>
            </span>
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2">
            {!manual && asset.symbol && <span className="font-mono text-sm">{asset.symbol}</span>}
            <span>{kindLabel(asset.kind, lang)}</span>
          </span>
        }
        className="pb-1"
      />

      <Card variant="glass" radius="blob" padding="none" className="overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-64 rounded-full bg-brand-500/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-fg-muted">{manual ? t("Valor actual", "Current value") : t("Tu posición vale", "Your holding is worth")}</p>
              <AnimatedNumber
                value={pos.valueCents}
                format={(n) => formatMoney(Math.round(n), baseCurrency, { locale })}
                className="mt-1 block text-[40px] font-extrabold leading-none tracking-[-0.04em] text-fg sm:text-[52px]"
              />
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <Delta ratio={pos.pnlRatio} size="sm" />
                <Money cents={pos.pnlCents} currency={baseCurrency} signed colored className="font-semibold" />
              </p>
            </div>
            {!manual && (
              <div className="sm:text-right">
                <p className="text-sm text-fg-muted">{t("Precio", "Price")}</p>
                <p className="money text-xl font-bold text-fg">{pos.price !== null ? formatPrice(pos.price, pos.quoteCurrency, locale) : "—"}</p>
                <span className="mt-1 inline-flex items-center gap-1.5 text-xs text-fg-muted">
                  <Delta ratio={pos.change24h} size="sm" /> 24 h
                </span>
              </div>
            )}
          </div>
          {!manual && <LiveIndicator asOf={asOf} stale={pos.stale} validating={live.isValidating} />}

          {!manual && (
            <SegmentedControl
              options={[
                { value: "value", label: t("Tu valor", "Your value") },
                { value: "price", label: t("Precio", "Price") },
              ]}
              value={chartMode}
              onChange={setChartMode}
              size="sm"
              ariaLabel={t("Qué mostrar en el gráfico", "What to show in the chart")}
              className="self-start"
            />
          )}
          <ValueChart
            key={chartMode}
            assetId={asset.id}
            baseCurrency={baseCurrency}
            mode={chartMode}
            liveValueCents={chartMode === "value" ? pos.valueCents : undefined}
            height={180}
            defaultRange={chartMode === "price" ? "1Y" : "MAX"}
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex">
        {manual ? (
          <>
            <Button onClick={() => setSheet({ kind: "manual" })} leftIcon={<RefreshCw />}>
              {t("Actualizar valor", "Update value")}
            </Button>
            <Button variant="secondary" onClick={() => setSheet({ kind: "op", side: "buy" })} leftIcon={<Plus />}>
              {t("Añadir aportación", "Add contribution")}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={() => setSheet({ kind: "op", side: "buy" })} leftIcon={<Plus />}>
              {t("Añadir aportación", "Add contribution")}
            </Button>
            <Button variant="secondary" onClick={() => setSheet({ kind: "op", side: "sell" })} leftIcon={<ArrowUpRight />} disabled={pos.units <= 0}>
              {t("Registrar venta", "Record sale")}
            </Button>
          </>
        )}
      </div>

      <Card as="section" aria-label={t("Tu posición", "Your holding")} padding="sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-1 sm:grid-cols-3">
          {!manual && <Stat label={t("Unidades", "Units")} value={`${formatUnits(pos.units, locale)}${asset.symbol ? ` ${asset.symbol}` : ""}`} />}
          {!manual && <Stat label={t("Precio medio", "Average price")} value={pos.avgPrice !== null ? formatPrice(pos.avgPrice, asset.quoteCurrency, locale) : "—"} />}
          <Stat label={t("Invertido", "Invested")} value={formatMoney(pos.investedCents, baseCurrency, { locale })} />
          <Stat label={t("Valor", "Value")} value={formatMoney(pos.valueCents, baseCurrency, { locale })} />
          <Stat
            label={t("Ganancia / pérdida", "Profit / loss")}
            value={formatMoney(pos.pnlCents, baseCurrency, { signed: true, locale })}
            tone={pos.pnlCents > 0 ? "up" : pos.pnlCents < 0 ? "down" : undefined}
          />
          <Stat
            label={t("Realizado en ventas", "Realised from sales")}
            value={formatMoney(pos.realizedCents, baseCurrency, { signed: true, locale })}
            tone={pos.realizedCents > 0 ? "up" : pos.realizedCents < 0 ? "down" : undefined}
          />
        </dl>
      </Card>

      <section aria-labelledby="ops-title" className="flex flex-col gap-3">
        <h2 id="ops-title" className="px-1 font-display text-xl font-bold tracking-tight text-fg">
          {t("Operaciones", "Transactions")}
        </h2>
        <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {operations.map((op) => (
            <li key={op.id} className="flex min-h-[64px] items-center gap-3 py-2.5 pl-4 pr-2">
              <IconTile
                icon={op.side === "buy" ? <ArrowDownLeft /> : <ArrowUpRight />}
                color={op.side === "buy" ? "var(--brand-500)" : "#F59E0B"}
                size="sm"
                shape="circle"
                className="max-[359px]:hidden"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium leading-snug text-fg">
                  {op.side === "buy" ? t("Compra", "Purchase") : t("Venta", "Sale")} · {formatDate(op.date, "medium", locale)}
                </p>
                <p className="break-words text-sm text-fg-muted">
                  {manual
                    ? (op.note ?? t("Aportación", "Contribution"))
                    : `${formatUnits(op.units, locale)} ${asset.symbol} ${t("a", "at")} ${formatPrice(op.unitPrice, asset.quoteCurrency, locale)}`}
                  {op.feeCents > 0 ? ` · ${t("comisión", "fee")} ${formatMoney(op.feeCents, op.currency, { locale })}` : ""}
                </p>
              </div>
              <span className="money shrink-0 text-[15px] font-semibold text-fg">
                {formatMoney(op.side === "sell" ? op.amountCents : -op.amountCents, op.currency, { signed: true, locale })}
              </span>
              <Menu
                label={t("Opciones de la operación", "Transaction options")}
                trigger={(p) => (
                  <IconButton
                    {...p}
                    aria-label={t(
                      `Opciones de la operación del ${formatDate(op.date, "medium", locale)}`,
                      `Options for the transaction on ${formatDate(op.date, "medium", locale)}`,
                    )}
                  >
                    <Ellipsis />
                  </IconButton>
                )}
                items={[
                  { label: t("Editar", "Edit"), icon: <Pencil />, onSelect: () => setSheet({ kind: "op", side: op.side, editing: op }) },
                  { label: t("Borrar", "Delete"), icon: <Trash2 />, tone: "danger", onSelect: () => setToDelete(op) },
                ]}
              />
            </li>
          ))}
        </ul>
      </section>

      <MarketDisclaimer />

      <Sheet
        open={sheet !== null}
        onClose={() => !submitting && setSheet(null)}
        title={sheetTitle}
        description={sheet?.kind === "manual" ? t("Escribe cuánto vale hoy en total.", "Enter its total value today.") : asset.name}
        footer={
          <Button type="submit" form={formId} fullWidth loading={submitting}>
            {sheet?.kind === "manual"
              ? t("Guardar valor", "Save value")
              : sheet?.kind === "op" && sheet.editing
                ? t("Guardar cambios", "Save changes")
                : sheet?.kind === "op" && sheet.side === "sell"
                  ? t("Registrar venta", "Record sale")
                  : t("Guardar aportación", "Save contribution")}
          </Button>
        }
      >
        {sheet?.kind === "op" && (
          <OperationForm
            key={sheet.editing?.id ?? sheet.side}
            formId={formId}
            asset={formAsset}
            side={sheet.side}
            editing={sheet.editing}
            baseCurrency={sheet.editing?.currency ?? baseCurrency}
            onSubmittingChange={setSubmitting}
            onDone={() => void refresh()}
          />
        )}
        {sheet?.kind === "manual" && (
          <ManualValueForm
            formId={formId}
            assetId={asset.id}
            currency={asset.quoteCurrency}
            onSubmittingChange={setSubmitting}
            onDone={() => void refresh()}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title={t("¿Borrar esta operación?", "Delete this transaction?")}
        description={
          operations.length === 1
            ? t("Es la única operación: se borrará también la inversión.", "It’s the only transaction, so the investment will be deleted too.")
            : t("Se recalcularán tus unidades y tu rentabilidad.", "Your units and return will be recalculated.")
        }
        confirmLabel={t("Borrar operación", "Delete transaction")}
      />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-fg-muted">{label}</dt>
      <dd className={cn(
          "money mt-0.5 text-[17px] font-bold [overflow-wrap:anywhere]",
          tone === "up" ? "text-success-fg" : tone === "down" ? "text-danger-fg" : "text-fg",
        )}>
        {value}
      </dd>
    </div>
  );
}

function ManualValueForm({
  formId,
  assetId,
  currency,
  onSubmittingChange,
  onDone,
}: {
  formId: string;
  assetId: string;
  currency: string;
  onSubmittingChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (value === null) {
      setError(t("Indica el valor actual.", "Enter the current value."));
      return;
    }
    onSubmittingChange(true);
    const res = await updateManualPriceAction(assetId, value);
    onSubmittingChange(false);
    if (!res.ok) {
      setError(res.fieldErrors?.currentValueCents ?? res.error);
      toast.error(res.error);
      return;
    }
    toast.success(t("Valor actualizado", "Value updated"));
    onDone();
  }
  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field label={t("Valor actual total", "Total current value")} error={error ?? undefined}>
        <AmountInput currency={currency} valueCents={value} onChangeCents={setValue} data-autofocus="" />
      </Field>
    </form>
  );
}
