"use client";

import { useId, useState } from "react";
import { useRouter } from "@/components/host/navigation";
import useSWR from "swr";
import { ArrowDownLeft, ArrowUpRight, Ellipsis, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAction, useAllows, useReader } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import {
  AnimatedNumber,
  Button,
  Card,
  ConfirmDialog,
  Delta,
  IconButton,
  IconTile,
  Menu,
  Money,
  PageHeader,
  SegmentedControl,
  Sheet,
  toast,
} from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { formatDate } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { formatMoney, formatPercent, formatPrice, formatUnits } from "@/lib/money";
import { routes } from "@/lib/site";
import { addOperationAction, deleteOperationAction } from "../actions";
import { incomeTotals, totalReturn, type PaymentView } from "../dividends/calc";
import { IncomeSection } from "../dividends/components/income-section";
import { operationLabel, operationText } from "../product-text";
import { isLoan, isShort, openingSide, paysIncome } from "../products";
import { kindLabel, type OperationView, type Portfolio, type PositionView } from "../types";
import type { AssetDetails, AssetKind, OpSide, PriceProvider } from "@/lib/db/schema/investments";
import { AssetLogo, LiveIndicator, MarketDisclaimer } from "./bits";
import { fetchJson, PORTFOLIO_REFRESH_MS, SUMMARY_URL } from "./data";
import { OperationForm, type FormAsset } from "./operation-form";
import { ProductDetails } from "./product-details";
import { Stat, toneOf } from "./stat";
import { TradeForm } from "./trade-form";
import { ValueChart } from "./value-chart";
import { TermsForm, ValueForm } from "./value-forms";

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
    details: AssetDetails | null;
  };
  position: PositionView;
  operations: OperationView[];
  payments: PaymentView[];
  accounts: AccountOption[];
  baseCurrency: string;
}

type SheetState = { kind: "op"; side: OpSide; editing?: OperationView } | { kind: "manual" } | { kind: "terms" } | null;

export function AssetScreen({ asset, position: initialPosition, operations, payments, accounts, baseCurrency }: AssetScreenProps) {
  const deleteOperation = useAction(deleteOperationAction);
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const manual = asset.provider === "manual";
  const { details } = asset;
  const short = isShort(details);
  const live = useSWR<Portfolio>(SUMMARY_URL, useReader(fetchJson), {
    refreshInterval: PORTFOLIO_REFRESH_MS,
    dedupingInterval: 10_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
  });
  const pos = live.data?.positions.find((p) => p.assetId === asset.id) ?? initialPosition;
  const [loadedAt] = useState(() => Date.now());
  const asOf = live.data?.asOf ?? pos.priceAsOf ?? loadedAt;

  const allows = useAllows();
  const [sheet, setSheet] = useState<SheetState>(null);
  const show = (next: SheetState) => allows(addOperationAction) && setSheet(next);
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
    const res = await deleteOperation(toDelete.id);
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

  const income = incomeTotals(payments);
  const total = totalReturn(pos, income.netCents);
  const opens = (side: OpSide) => side === openingSide(details);
  const labels = actionLabels(details, t);
  const open = pos.units !== 0;

  const sheetTitle =
    sheet?.kind === "manual"
      ? labels.value
      : sheet?.kind === "terms"
        ? t("Editar condiciones", "Edit terms")
        : sheet?.kind === "op"
          ? sheet.editing
            ? t("Editar operación", "Edit transaction")
            : opens(sheet.side)
              ? labels.open
              : labels.close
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
              <p className="text-sm font-medium text-fg-muted">{short ? t("Lo que costaría recomprarla", "What it would cost to buy back") : manual ? t("Valor actual", "Current value") : t("Tu posición vale", "Your holding is worth")}</p>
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
        {details ? (
          <>
            {manual && (
              <Button onClick={() => show(isLoan(details) ? { kind: "terms" } : { kind: "manual" })} leftIcon={isLoan(details) ? <Pencil /> : <RefreshCw />} disabled={!open}>
                {isLoan(details) ? t("Editar condiciones", "Edit terms") : labels.value}
              </Button>
            )}
            <Button variant="secondary" onClick={() => show({ kind: "op", side: short ? "buy" : "sell" })} leftIcon={<ArrowUpRight />} disabled={!open}>
              {labels.close}
            </Button>
            <Button variant="secondary" onClick={() => show({ kind: "op", side: openingSide(details) })} leftIcon={<Plus />}>
              {labels.open}
            </Button>
          </>
        ) : manual ? (
          <>
            <Button onClick={() => show({ kind: "manual" })} leftIcon={<RefreshCw />}>
              {labels.value}
            </Button>
            <Button variant="secondary" onClick={() => show({ kind: "op", side: "buy" })} leftIcon={<Plus />}>
              {labels.open}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={() => show({ kind: "op", side: "buy" })} leftIcon={<Plus />}>
              {labels.open}
            </Button>
            <Button variant="secondary" onClick={() => show({ kind: "op", side: "sell" })} leftIcon={<ArrowUpRight />} disabled={!open}>
              {labels.close}
            </Button>
          </>
        )}
      </div>

      {details && <ProductDetails details={details} position={pos} />}

      <Card as="section" aria-label={t("Tu posición", "Your holding")} padding="sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-1 sm:grid-cols-3">
          {!manual && !details && <Stat label={t("Unidades", "Units")} value={`${formatUnits(pos.units, locale)}${asset.symbol ? ` ${asset.symbol}` : ""}`} />}
          {!manual && !details && <Stat label={t("Precio medio", "Average price")} value={pos.avgPrice !== null ? formatPrice(pos.avgPrice, asset.quoteCurrency, locale) : "—"} />}
          <Stat label={short ? t("Prima cobrada", "Premium collected") : t("Invertido", "Invested")} value={formatMoney(short ? 0 - pos.investedCents : pos.investedCents, baseCurrency, { locale })} />
          <Stat label={t("Valor", "Value")} value={formatMoney(pos.valueCents, baseCurrency, { locale })} />
          <Stat
            label={t("Ganancia / pérdida", "Profit / loss")}
            value={formatMoney(pos.pnlCents, baseCurrency, { signed: true, locale })}
            tone={toneOf(pos.pnlCents)}
          />
          <Stat
            label={details ? t("Ganado al cerrar", "Realised on closing") : t("Realizado en ventas", "Realised from sales")}
            value={formatMoney(pos.realizedCents, baseCurrency, { signed: true, locale })}
            tone={toneOf(pos.realizedCents)}
          />
          {payments.length > 0 && (
            <>
              <Stat label={t("Cobrado (neto)", "Paid out (net)")} value={formatMoney(income.netCents, baseCurrency, { signed: true, locale })} tone={toneOf(income.netCents)} />
              <Stat
                label={t("Rentabilidad total", "Total return")}
                value={`${formatMoney(total.cents, baseCurrency, { signed: true, locale })}${total.ratio === null ? "" : ` (${formatPercent(total.ratio, { digits: 1, locale })})`}`}
                tone={toneOf(total.cents)}
              />
            </>
          )}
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
                icon={opens(op.side) ? <ArrowDownLeft /> : <ArrowUpRight />}
                color={opens(op.side) ? "var(--brand-500)" : "#F59E0B"}
                size="sm"
                shape="circle"
                className="max-[359px]:hidden"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium leading-snug text-fg">
                  {operationLabel(op, details, t)} · {formatDate(op.date, "medium", locale)}
                </p>
                <p className="break-words text-sm text-fg-muted">
                  {details
                    ? (operationText(op, details, asset.quoteCurrency, locale, t) ?? op.note)
                    : manual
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
                  { label: t("Editar", "Edit"), icon: <Pencil />, onSelect: () => show({ kind: "op", side: op.side, editing: op }) },
                  { label: t("Borrar", "Delete"), icon: <Trash2 />, tone: "danger", onSelect: () => allows(deleteOperationAction) && setToDelete(op) },
                ]}
              />
            </li>
          ))}
        </ul>
      </section>

      {(paysIncome(asset.kind) || payments.length > 0) && (
        <IncomeSection asset={{ id: asset.id, name: asset.name, kind: asset.kind, currency: asset.quoteCurrency }} payments={payments} accounts={accounts} />
      )}

      <MarketDisclaimer />

      <Sheet
        open={sheet !== null}
        onClose={() => !submitting && setSheet(null)}
        title={sheetTitle}
        description={sheet?.kind === "manual" && !details ? t("Escribe cuánto vale hoy en total.", "Enter its total value today.") : asset.name}
        footer={
          <Button type="submit" form={formId} fullWidth loading={submitting}>
            {sheet?.kind === "manual"
              ? t("Guardar valor", "Save value")
              : sheet?.kind === "terms" || (sheet?.kind === "op" && sheet.editing)
                ? t("Guardar cambios", "Save changes")
                : sheet?.kind === "op" && !opens(sheet.side)
                  ? labels.close
                  : t("Guardar aportación", "Save contribution")}
          </Button>
        }
      >
        {sheet?.kind === "op" && details && (
          <TradeForm
            key={sheet.editing?.id ?? sheet.side}
            formId={formId}
            asset={{ id: asset.id, quoteCurrency: asset.quoteCurrency, details }}
            openUnits={Math.abs(pos.units)}
            opening={opens(sheet.side)}
            editing={sheet.editing}
            baseCurrency={baseCurrency}
            onSubmittingChange={setSubmitting}
            onDone={() => void refresh()}
          />
        )}
        {sheet?.kind === "op" && !details && (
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
          <ValueForm formId={formId} assetId={asset.id} currency={asset.quoteCurrency} details={details} onSubmittingChange={setSubmitting} onDone={() => void refresh()} />
        )}
        {sheet?.kind === "terms" && isLoan(details) && (
          <TermsForm
            formId={formId}
            asset={{ id: asset.id, name: asset.name, quoteCurrency: asset.quoteCurrency, details }}
            units={pos.units}
            price={pos.price ?? 1}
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
            ? payments.length > 0
              ? t("Es la única operación: se borrarán también la inversión, sus cobros y los ingresos que crearon.", "It’s the only transaction, so the investment, its payments and the income they added will be deleted too.")
              : t("Es la única operación: se borrará también la inversión.", "It’s the only transaction, so the investment will be deleted too.")
            : t("Se recalcularán tus unidades y tu rentabilidad.", "Your units and return will be recalculated.")
        }
        confirmLabel={t("Borrar operación", "Delete transaction")}
      />
    </div>
  );
}

/** Cómo se llama en cada tipo ampliar la posición, cerrarla y poner al día su valor. */
function actionLabels(details: AssetDetails | null, t: Translate): { open: string; close: string; value: string } {
  const value = t("Actualizar valor", "Update value");
  switch (details?.kind) {
    case "option":
      return { open: t("Añadir contratos", "Add contracts"), close: t("Cerrar posición", "Close position"), value: t("Actualizar prima", "Update premium") };
    case "metal":
      return { open: t("Añadir compra", "Add purchase"), close: t("Registrar venta", "Record sale"), value };
    case "pension":
      return { open: t("Añadir aportación", "Add contribution"), close: t("Registrar rescate", "Record withdrawal"), value };
    case "crowdfunding":
    case "fixed":
      return { open: t("Añadir capital", "Add capital"), close: t("Registrar devolución", "Record repayment"), value };
    default:
      return { open: t("Añadir aportación", "Add contribution"), close: t("Registrar venta", "Record sale"), value };
  }
}
