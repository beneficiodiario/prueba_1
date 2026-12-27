"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Search } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { CurrencyOptions } from "@/components/currency-options";
import { rescaleCents } from "@/lib/money";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Chip, Field, Input, SegmentedControl, Select, Sheet, Skeleton, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import type { AssetSearchResult } from "@/server/market/types";
import { addManualAssetAction } from "../actions";
import { PRODUCT_KINDS, type ProductKind } from "../products";
import { AssetLogo } from "./bits";
import { useAssetSearch, type SearchGroup } from "./data";
import { OperationForm, type FormAsset, type PickedAsset } from "./operation-form";
import { ProductForm } from "./product-form";

const groupOptions = (t: Translate): { value: SearchGroup; label: string }[] => [
  { value: "crypto", label: t("Cripto", "Crypto") },
  { value: "stock", label: t("Acciones", "Stocks") },
  { value: "funds", label: t("ETF y fondos", "ETFs & funds") },
  { value: "other", label: t("Otro", "Other") },
];

/** Lo que no sale del buscador. "custom" es un activo cualquiera con el valor puesto a mano. */
type OtherKind = ProductKind | "custom";

const otherLabels = (t: Translate): Record<OtherKind, string> => ({
  custom: t("Otro activo", "Other asset"),
  pension: t("Plan de pensiones", "Pension plan"),
  crowdfunding: "Crowdfunding",
  fixed: t("Depósito, letra o bono", "Deposit, bill or bond"),
  option: t("Opción", "Option"),
  metal: t("Metal físico", "Physical metal"),
});

const otherDescriptions = (t: Translate): Record<OtherKind, string> => ({
  custom: t("Para lo que no cotiza: un piso, un fondo privado, un coche…", "For anything that isn’t traded: a flat, a private fund, a car…"),
  pension: t("Tus aportaciones y lo que valen hoy.", "Your contributions and what they’re worth today."),
  crowdfunding: t("El capital que prestas y lo que esperas cobrar.", "The capital you lend and what you expect to get back."),
  fixed: t("Lo que pones, su interés y cuándo vence.", "What you put in, its interest and when it matures."),
  option: t("Contratos comprados o vendidos sobre un subyacente.", "Contracts bought or sold on an underlying."),
  metal: t("Lingotes y monedas, al precio del metal.", "Bars and coins, at the metal’s price."),
});

const PLACEHOLDER: Record<Exclude<SearchGroup, "other">, string> = {
  crypto: "Bitcoin, ETH, Solana…",
  stock: "Apple, NVDA, Santander…",
  funds: "VWCE, MSCI World, S&P 500…",
};

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Alta de inversión: 1) busca el activo, 2) importe y fecha con vista previa. "Otro" abre los que no se buscan. */
export function AddInvestmentSheet({
  open,
  onClose,
  baseCurrency,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  baseCurrency: string;
  onSaved: (assetId: string) => void;
}) {
  const { t } = useI18n();
  const formId = useId();
  const reduced = useReducedMotion();
  const [group, setGroup] = useState<SearchGroup>("crypto");
  const [other, setOther] = useState<OtherKind>("custom");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PickedAsset | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const debounced = useDebounced(query.trim(), 300);
  const search = useAssetSearch(open && !selected ? group : "other", debounced);

  // Al cerrar, se vuelve al primer paso.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setSelected(null);
      setQuery("");
      setSubmitting(false);
    }
  }

  const step = selected ? "details" : group === "other" ? "manual" : "search";
  const formAsset: FormAsset | null = selected
    ? { search: selected, provider: selected.provider, providerId: selected.providerId, symbol: selected.symbol, name: selected.name, kind: selected.kind }
    : null;

  const title = step === "details" ? (selected?.name ?? "") : step === "manual" ? otherLabels(t)[other] : t("Añadir inversión", "Add investment");
  const description =
    step === "details"
      ? t("Dinos cuánto y cuándo: calculamos las unidades con el precio de ese día.", "Tell us how much and when: we work out the units from that day’s price.")
      : step === "manual"
        ? otherDescriptions(t)[other]
        : t("Busca lo que compraste.", "Search for what you bought.");

  // Al pasar de paso, el botón pulsado (resultado o "Cambiar") desaparece y el foco caería
  // en <body>: se lleva al campo principal del paso nuevo.
  const stepRef = useRef<HTMLDivElement>(null);
  const focusStep = () => {
    const el = stepRef.current;
    const active = document.activeElement;
    if (!el || (active && active !== document.body && active.isConnected)) return;
    el.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
  };

  const slide = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 }, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] as const } };

  const footer =
    step === "search" ? undefined : (
      <div className="flex gap-2">
        {step === "details" && (
          <Button variant="secondary" onClick={() => setSelected(null)} leftIcon={<ArrowLeft />} disabled={submitting} className="shrink-0">
            {t("Cambiar", "Change")}
          </Button>
        )}
        <Button type="submit" form={formId} fullWidth loading={submitting}>
          {step === "manual" && other === "custom" ? t("Guardar activo", "Save asset") : t("Guardar inversión", "Save investment")}
        </Button>
      </div>
    );

  return (
    <Sheet open={open} onClose={onClose} title={title} description={description} footer={footer} size="md">
      <AnimatePresence mode="wait" initial={false}>
        {step === "details" && formAsset && selected ? (
          <motion.div
            key={`details-${selected.provider}:${selected.providerId}`}
            ref={stepRef}
            {...slide}
            onAnimationComplete={focusStep}
            className="flex flex-col gap-4"
          >
            <div className="flex items-center gap-3 rounded-card bg-surface-sunken px-3 py-2.5">
              <AssetLogo logoUrl={selected.logoUrl} kind={selected.kind} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-fg">{selected.name}</p>
                <p className="truncate text-sm text-fg-muted">
                  <span className="font-mono text-[13px]">{selected.symbol}</span>
                  {selected.exchange ? ` · ${selected.exchange}` : ""}
                </p>
              </div>
            </div>
            <OperationForm
              formId={formId}
              asset={formAsset}
              side="buy"
              baseCurrency={baseCurrency}
              onSubmittingChange={setSubmitting}
              onDone={({ assetId }) => onSaved(assetId)}
            />
          </motion.div>
        ) : (
          <motion.div key="search" ref={stepRef} {...slide} onAnimationComplete={focusStep} className="flex flex-col gap-4">
            <div className="-mx-1 overflow-x-auto px-1 no-scrollbar">
              <SegmentedControl options={groupOptions(t)} value={group} onChange={setGroup} size="sm" ariaLabel={t("Tipo de activo", "Asset type")} className="min-w-full" fullWidth />
            </div>
            {step === "manual" ? (
              <>
                <div role="group" aria-label={t("Qué quieres añadir", "What you want to add")} className="flex flex-wrap gap-2">
                  {(["custom", ...PRODUCT_KINDS] as const).map((kind) => (
                    <Chip key={kind} selected={other === kind} onClick={() => setOther(kind)} disabled={submitting}>
                      {otherLabels(t)[kind]}
                    </Chip>
                  ))}
                </div>
                {other === "custom" ? (
                  <ManualAssetForm formId={formId} baseCurrency={baseCurrency} onSubmittingChange={setSubmitting} onSaved={onSaved} />
                ) : (
                  <ProductForm
                    key={other}
                    kind={other}
                    formId={formId}
                    baseCurrency={baseCurrency}
                    onSubmittingChange={setSubmitting}
                    onSaved={onSaved}
                    onPickFund={(fund) => setSelected({ ...fund, kind: "pension" })}
                  />
                )}
              </>
            ) : (
              <>
                <Input
                  type="search"
                  leftIcon={<Search />}
                  placeholder={PLACEHOLDER[group as Exclude<SearchGroup, "other">]}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={t("Buscar activo", "Search for an asset")}
                  autoComplete="off"
                  enterKeyHint="search"
                  data-autofocus=""
                />
                <SearchResults
                  heading={debounced ? null : t("Populares", "Popular")}
                  loading={search.isLoading || (debounced !== "" && search.isValidating && !search.data)}
                  error={search.error ? t("No hemos podido buscar ahora. Inténtalo en unos segundos.", "We couldn’t search right now. Try again in a few seconds.") : null}
                  results={search.data ?? []}
                  empty={
                    debounced
                      ? t(
                          `No encontramos “${debounced}”. Prueba con el ticker (p. ej. VWCE o BTC).`,
                          `We couldn’t find “${debounced}”. Try the ticker (e.g. VWCE or BTC).`,
                        )
                      : t("Escribe para buscar.", "Type to search.")
                  }
                  onPick={setSelected}
                />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  );
}

function SearchResults({
  heading,
  loading,
  error,
  results,
  empty,
  onPick,
}: {
  heading: string | null;
  loading: boolean;
  error: string | null;
  results: AssetSearchResult[];
  empty: string;
  onPick: (r: AssetSearchResult) => void;
}) {
  const { t } = useI18n();
  if (loading && results.length === 0) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label={t("Buscando", "Searching")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-1 py-2">
            <Skeleton className="size-11 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (error) return <p className="px-1 py-6 text-center text-sm text-danger-fg">{error}</p>;
  if (results.length === 0) return <p className="px-1 py-6 text-center text-sm text-fg-muted" aria-live="polite">{empty}</p>;
  return (
    <div aria-live="polite">
      {heading && <h3 className="mb-1 px-1 text-sm font-semibold text-fg-muted">{heading}</h3>}
      <ul className="-mx-2 flex flex-col">
        {results.map((r) => (
          <li key={`${r.provider}:${r.providerId}`}>
            <button
              type="button"
              onClick={() => onPick(r)}
              aria-label={`${r.name}, ${r.symbol}${r.exchange ? `, ${r.exchange}` : ""}${r.currency ? t(`, en ${r.currency}`, `, in ${r.currency}`) : ""}`}
              className="flex min-h-[60px] w-full items-center gap-3 rounded-[18px] px-2 py-2 text-left transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken active:scale-[0.985]"
            >
              <AssetLogo logoUrl={r.logoUrl} kind={r.kind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-fg">{r.name}</span>
                <span className="mt-0.5 block truncate text-sm text-fg-muted">
                  <span className="font-mono text-[13px]">{r.symbol}</span>
                  {r.exchange ? ` · ${r.exchange}` : ""}
                </span>
              </span>
              {r.currency && <span className="shrink-0 rounded-pill bg-surface-sunken px-2 py-0.5 text-xs font-medium text-fg-muted">{r.currency}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ManualAssetForm({
  formId,
  baseCurrency,
  onSubmittingChange,
  onSaved,
}: {
  formId: string;
  baseCurrency: string;
  onSubmittingChange: (v: boolean) => void;
  onSaved: (assetId: string) => void;
}) {
  const addManualAsset = useAction(addManualAssetAction);
  const { t } = useI18n();
  const today = todayISO();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [invested, setInvested] = useState<number | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("Ponle un nombre, por ejemplo «Piso Valencia».", "Give it a name, for example “Valencia flat”.");
    if (!invested) next.investedCents = t("Indica cuánto invertiste.", "Enter how much you invested.");
    if (current === null) next.currentValueCents = t("Indica cuánto vale hoy (aunque sea aproximado).", "Enter what it’s worth today (a rough figure is fine).");
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    onSubmittingChange(true);
    const res = await addManualAsset({ name, currency, investedCents: invested ?? 0, currentValueCents: current ?? 0, date });
    onSubmittingChange(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    toast.success(t("Activo guardado", "Asset saved"), {
      description: t(`${name.trim()} ya está en tu cartera.`, `${name.trim()} is now in your portfolio.`),
    });
    onSaved(res.data.assetId);
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field label={t("Nombre", "Name")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("Piso Valencia, fondo privado…", "Valencia flat, private fund…")} data-autofocus="" />
      </Field>
      <Field label={t("Cuánto invertiste", "How much you invested")} error={errors.investedCents}>
        <AmountInput currency={currency} valueCents={invested} onChangeCents={setInvested} />
      </Field>
      <Field label={t("Cuánto vale hoy", "What it’s worth today")} error={errors.currentValueCents} hint={t("Puedes actualizarlo cuando quieras.", "You can update it whenever you like.")}>
        <AmountInput currency={currency} valueCents={current} onChangeCents={setCurrent} />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label={t("Moneda", "Currency")}>
          <Select
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setInvested((cents) => rescaleCents(cents, currency, e.target.value));
              setCurrent((cents) => rescaleCents(cents, currency, e.target.value));
            }}
          >
            <CurrencyOptions current={currency} />
          </Select>
        </Field>
        <Field label={t("Fecha", "Date")} error={errors.date}>
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </form>
  );
}
