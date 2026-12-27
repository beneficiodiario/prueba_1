"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Field, Input, SegmentedControl, Select, Switch, toast } from "@/components/ui";
import type { Metal } from "@/lib/db/schema/investments";
import { todayISO } from "@/lib/dates";
import { formatMoney, rescaleCents } from "@/lib/money";
import type { AssetSearchResult } from "@/server/market/types";
import { addProductAction } from "../actions";
import { metalLabel } from "../product-text";
import { TROY_OUNCE_GRAMS, openingSide, optionCashCents, type ProductKind } from "../products";
import type { ProductInput } from "../products-service";
import { useAssetSearch } from "./data";
import { CurrencyAndDate, DecimalInput, FormNote, useSubmit, type FieldErrors, type SheetFormProps } from "./form-bits";
import { LoanFields, useLoanTerms } from "./loan-fields";
import { parseDecimal } from "./operation-form";

interface ProductFormProps extends SheetFormProps {
  baseCurrency: string;
  onSaved: (assetId: string) => void;
}

/** Alta de un tipo con campos propios. `onPickFund`: el plan estaba en el buscador y tiene precio de mercado. */
export function ProductForm({ kind, onPickFund, ...props }: ProductFormProps & { kind: ProductKind; onPickFund: (fund: AssetSearchResult) => void }) {
  switch (kind) {
    case "pension":
      return <PensionForm {...props} onPickFund={onPickFund} />;
    case "crowdfunding":
      return <CrowdfundingForm {...props} />;
    case "fixed":
      return <FixedForm {...props} />;
    case "option":
      return <OptionForm {...props} />;
    case "metal":
      return <MetalForm {...props} />;
  }
}

/** Lo que comparten todos: importe, moneda, fecha y el envío. */
function useProduct({ baseCurrency, onSubmittingChange, onSaved }: ProductFormProps) {
  const addProduct = useAction(addProductAction);
  const { t } = useI18n();
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [currency, setCurrency] = useState(baseCurrency);
  const [date, setDate] = useState(todayISO());
  const { errors, submit } = useSubmit(onSubmittingChange);
  const save = async (e: FormEvent, missing: FieldErrors, build: () => ProductInput) => {
    e.preventDefault();
    const saved = await submit({ date: !date || date > todayISO() ? t("Elige una fecha de hoy o anterior.", "Choose today’s date or earlier.") : undefined, ...missing }, () => addProduct(build()));
    if (!saved) return;
    toast.success(t("Inversión guardada", "Investment saved"));
    onSaved(saved.data.assetId);
  };
  const changeCurrency = (next: string) => {
    setCurrency(next);
    setAmountCents((cents) => rescaleCents(cents, currency, next));
  };
  return { amountCents, setAmountCents, currency, changeCurrency, date, setDate, errors, save };
}

type Product = ReturnType<typeof useProduct>;

function Form({ formId, onSubmit, children }: { formId: string; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {children}
    </form>
  );
}

function WhenField({ product, label }: { product: Product; label?: string }) {
  return <CurrencyAndDate currency={product.currency} onCurrency={product.changeCurrency} date={product.date} onDate={product.setDate} dateLabel={label} error={product.errors.date} />;
}

function useMissing() {
  const { t } = useI18n();
  return {
    name: (value: string) => (value.trim() ? undefined : t("Ponle un nombre.", "Give it a name.")),
    amount: (cents: number | null) => (cents ? undefined : t("Indica cuánto pusiste.", "Enter how much you put in.")),
  };
}

// ───────────────────────── Plan de pensiones ─────────────────────────

function PensionForm({ onPickFund, ...props }: ProductFormProps & { onPickFund: (fund: AssetSearchResult) => void }) {
  const { t, lang } = useI18n();
  const product = useProduct(props);
  const missing = useMissing();
  const [name, setName] = useState("");
  const [byUnits, setByUnits] = useState(false);
  const [paidPrice, setPaidPrice] = useState("");
  const [currentPrice, setCurrentPrice] = useState("");
  const [current, setCurrent] = useState<number | null>(null);
  const { errors, amountCents, currency, date } = product;
  const unitPrice = parseDecimal(paidPrice, lang);

  const onSubmit = (e: FormEvent) =>
    void product.save(
      e,
      { name: missing.name(name), amountCents: missing.amount(amountCents), unitPrice: byUnits && unitPrice === null ? t("Indica el valor liquidativo.", "Enter the net asset value.") : undefined },
      () => ({
        kind: "pension",
        name,
        currency,
        date,
        amountCents: amountCents ?? 0,
        ...(byUnits ? { unitPrice, currentUnitPrice: parseDecimal(currentPrice, lang) } : { currentValueCents: current }),
      }),
    );

  return (
    <Form formId={props.formId} onSubmit={onSubmit}>
      <Field
        label={t("Nombre del plan", "Plan name")}
        error={errors.name}
        hint={t("Si al escribirlo (o con su ISIN) sale abajo, elígelo: su valor se actualiza solo.", "If it shows up below as you type its name (or ISIN), choose it and its value updates by itself.")}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" data-autofocus="" />
      </Field>
      <FundMatches query={name} onPick={onPickFund} />
      <Field label={t("Cuánto has aportado", "How much you’ve contributed")} error={errors.amountCents}>
        <AmountInput currency={currency} valueCents={amountCents} onChangeCents={product.setAmountCents} />
      </Field>
      <WhenField product={product} />
      <SwitchRow label={t("Sé el valor liquidativo", "I know the net asset value")} checked={byUnits} onChange={setByUnits} />
      {byUnits ? (
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <Field label={t("El día de la aportación", "On the contribution date")} error={errors.unitPrice}>
            <DecimalInput value={paidPrice} onText={setPaidPrice} placeholder={t("12,3456", "12.3456")} />
          </Field>
          <Field label={t("Hoy (opcional)", "Today (optional)")} error={errors.currentUnitPrice}>
            <DecimalInput value={currentPrice} onText={setCurrentPrice} placeholder={t("12,9871", "12.9871")} />
          </Field>
        </div>
      ) : (
        <Field label={t("Cuánto vale hoy (opcional)", "What it’s worth today (optional)")} error={errors.currentValueCents} hint={t("Puedes actualizarlo cuando quieras.", "You can update it whenever you like.")}>
          <AmountInput currency={currency} valueCents={current} onChangeCents={setCurrent} />
        </Field>
      )}
    </Form>
  );
}

/** Fondos del buscador que coinciden con lo escrito. Algunos planes están; la mayoría, no. */
function FundMatches({ query, onPick }: { query: string; onPick: (fund: AssetSearchResult) => void }) {
  const { t } = useI18n();
  const [asked, setAsked] = useState("");
  const text = query.trim();
  const { data, isLoading, error } = useAssetSearch(asked ? "funds" : "other", asked);
  const funds = asked ? (data ?? []).filter((r) => r.kind === "fund").slice(0, 5) : [];
  if (text.length < 3) return null;
  return (
    <div className="-mt-2 flex flex-col gap-1" aria-live="polite">
      {asked !== text && (
        <button type="button" onClick={() => setAsked(text)} className="inline-flex h-11 items-center gap-2 self-start rounded-pill px-3 text-sm font-medium text-brand-fg transition-colors hover:bg-brand-500/10">
          <Search aria-hidden className="size-4" />
          {t("Buscar si tiene precio de mercado", "Check for a market price")}
        </button>
      )}
      {asked === text && !isLoading && funds.length === 0 && (
        <p className="px-1 text-sm text-fg-muted">
          {error ? t("No hemos podido buscar ahora. Puedes seguir a mano.", "We couldn’t search right now. You can carry on by hand.") : t("No está entre los que tienen precio: sigue a mano.", "It isn’t among the ones with a price, so carry on by hand.")}
        </p>
      )}
      {funds.map((fund) => (
        <button
          key={fund.providerId}
          type="button"
          onClick={() => onPick(fund)}
          className="flex min-h-12 w-full flex-col justify-center rounded-field px-3 py-2 text-left transition-colors hover:bg-surface-sunken"
        >
          <span className="text-[15px] font-medium text-fg">{fund.name}</span>
          <span className="font-mono text-[13px] text-fg-muted">{fund.symbol}</span>
        </button>
      ))}
    </div>
  );
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
      <span className="text-[15px] font-medium text-fg">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

// ───────────────────────── Crowdfunding ─────────────────────────

function CrowdfundingForm(props: ProductFormProps) {
  const { t } = useI18n();
  const product = useProduct(props);
  const missing = useMissing();
  const terms = useLoanTerms();
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("");
  const [type, setType] = useState<"property" | "loan">("property");
  const { errors, amountCents, currency, date } = product;

  const onSubmit = (e: FormEvent) =>
    void product.save(e, { name: missing.name(name), amountCents: missing.amount(amountCents) }, () => ({
      kind: "crowdfunding",
      name,
      platform,
      type,
      currency,
      date,
      amountCents: amountCents ?? 0,
      ...terms.values,
    }));

  return (
    <Form formId={props.formId} onSubmit={onSubmit}>
      <SegmentedControl
        options={[
          { value: "property", label: t("Inmobiliario", "Property") },
          { value: "loan", label: t("Préstamos", "Loans") },
        ]}
        value={type}
        onChange={setType}
        fullWidth
        size="sm"
        ariaLabel={t("Tipo de crowdfunding", "Type of crowdfunding")}
      />
      <Field label={t("Proyecto o préstamo", "Project or loan")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} data-autofocus="" />
      </Field>
      <Field label={t("Plataforma (opcional)", "Platform (optional)")} error={errors.platform}>
        <Input value={platform} onChange={(e) => setPlatform(e.target.value)} maxLength={60} />
      </Field>
      <Field label={t("Capital invertido", "Capital invested")} error={errors.amountCents}>
        <AmountInput currency={currency} valueCents={amountCents} onChangeCents={product.setAmountCents} />
      </Field>
      <WhenField product={product} />
      <LoanFields terms={terms} errors={errors} />
    </Form>
  );
}

// ───────────────────────── Depósitos, letras y bonos ─────────────────────────

function FixedForm(props: ProductFormProps) {
  const { t } = useI18n();
  const product = useProduct(props);
  const missing = useMissing();
  const terms = useLoanTerms();
  const [name, setName] = useState("");
  const [type, setType] = useState<"deposit" | "bill" | "bond">("deposit");
  const [nominal, setNominal] = useState<number | null>(null);
  const { errors, amountCents, currency, date } = product;
  const deposit = type === "deposit";

  const onSubmit = (e: FormEvent) =>
    void product.save(e, { name: missing.name(name), amountCents: missing.amount(amountCents) }, () => ({
      kind: "fixed",
      name,
      type,
      currency,
      date,
      amountCents: amountCents ?? 0,
      nominalCents: deposit ? null : nominal,
      ...terms.values,
    }));

  return (
    <Form formId={props.formId} onSubmit={onSubmit}>
      <SegmentedControl
        options={[
          { value: "deposit", label: t("Depósito", "Deposit") },
          { value: "bill", label: t("Letra", "Bill") },
          { value: "bond", label: t("Bono", "Bond") },
        ]}
        value={type}
        onChange={setType}
        fullWidth
        size="sm"
        ariaLabel={t("Tipo de renta fija", "Type of fixed income")}
      />
      <Field label={t("Nombre", "Name")} error={errors.name}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder={{ deposit: t("Depósito a 12 meses", "12-month deposit"), bill: t("Letra del Tesoro a 6 meses", "6-month Treasury bill"), bond: t("Bono del Estado a 5 años", "5-year government bond") }[type]}
          data-autofocus=""
        />
      </Field>
      <Field label={deposit ? t("Cuánto has metido", "How much you put in") : t("Cuánto pagaste", "What you paid")} error={errors.amountCents}>
        <AmountInput currency={currency} valueCents={amountCents} onChangeCents={product.setAmountCents} />
      </Field>
      {!deposit && (
        <Field label={t("Cuánto devuelve al vencer (nominal)", "What it pays back at maturity (face value)")} error={errors.nominalCents} hint={t("Si lo dejas vacío, lo mismo que pagaste.", "Leave it blank if it’s the same as you paid.")}>
          <AmountInput currency={currency} valueCents={nominal} onChangeCents={setNominal} />
        </Field>
      )}
      <WhenField product={product} />
      <LoanFields terms={terms} errors={errors} withInterest={type !== "bill"} />
      {type === "bill" && <FormNote>{t("Una letra no paga intereses: ganas la diferencia entre lo que pagas y lo que devuelve.", "A bill pays no interest: you earn the difference between what you pay and what it pays back.")}</FormNote>}
    </Form>
  );
}

// ───────────────────────── Opciones ─────────────────────────

function OptionForm(props: ProductFormProps) {
  const { t, lang, locale } = useI18n();
  const product = useProduct(props);
  const [position, setPosition] = useState<"long" | "short">("long");
  const [type, setType] = useState<"call" | "put">("call");
  const [underlying, setUnderlying] = useState("");
  const [strikeText, setStrikeText] = useState("");
  const [expiry, setExpiry] = useState("");
  const [contractsText, setContractsText] = useState("1");
  const [multiplierText, setMultiplierText] = useState("100");
  const [premiumText, setPremiumText] = useState("");
  const [feeCents, setFeeCents] = useState<number | null>(null);
  const { errors, currency, date } = product;

  const strike = parseDecimal(strikeText, lang);
  const contracts = parseDecimal(contractsText, lang);
  const multiplier = parseDecimal(multiplierText, lang);
  const premium = parseDecimal(premiumText, lang);
  const short = position === "short";
  const side = openingSide({ kind: "option", underlying, type, position, strike: strike ?? 0, expiry, multiplier: multiplier ?? 1 });
  const total = contracts && multiplier && premium ? optionCashCents({ side, contracts, multiplier, premium, feeCents: feeCents ?? 0, currency }) : null;

  const onSubmit = (e: FormEvent) =>
    void product.save(
      e,
      {
        underlying: underlying.trim() ? undefined : t("Indica el subyacente.", "Enter the underlying."),
        strike: strike === null ? t("Indica el precio de ejercicio.", "Enter the strike price.") : undefined,
        expiry: expiry ? undefined : t("Indica cuándo vence.", "Enter when it expires."),
        contracts: contracts === null ? t("Indica los contratos.", "Enter the contracts.") : undefined,
        multiplier: multiplier === null ? t("Indica el multiplicador.", "Enter the multiplier.") : undefined,
        premium: premium === null ? t("Indica la prima.", "Enter the premium.") : undefined,
      },
      () => ({ kind: "option", underlying, type, position, strike: strike ?? 0, expiry, contracts: contracts ?? 0, multiplier: multiplier ?? 0, premium: premium ?? 0, feeCents: feeCents ?? 0, currency, date }),
    );

  return (
    <Form formId={props.formId} onSubmit={onSubmit}>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <SegmentedControl
          options={[
            { value: "long", label: t("Comprada", "Bought") },
            { value: "short", label: t("Vendida", "Sold") },
          ]}
          value={position}
          onChange={setPosition}
          fullWidth
          size="sm"
          ariaLabel={t("La has comprado o vendido", "You bought or sold it")}
        />
        <SegmentedControl
          options={[
            { value: "call", label: "Call" },
            { value: "put", label: "Put" },
          ]}
          value={type}
          onChange={setType}
          fullWidth
          size="sm"
          ariaLabel={t("Tipo de opción", "Type of option")}
        />
      </div>
      {short && (
        <FormNote>
          {t(
            "Vendida es una obligación: cobras la prima y su valor resta de tu cartera hasta que la cierres, venza o te la ejerzan.",
            "A sold option is an obligation: you collect the premium and its value counts against your portfolio until you close it, it expires or it’s assigned.",
          )}
        </FormNote>
      )}
      <Field label={t("Subyacente", "Underlying")} error={errors.underlying}>
        <Input value={underlying} onChange={(e) => setUnderlying(e.target.value)} maxLength={30} placeholder="AAPL, IBEX 35…" autoComplete="off" data-autofocus="" />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label={t("Precio de ejercicio", "Strike price")} error={errors.strike}>
          <DecimalInput value={strikeText} onText={setStrikeText} placeholder="200" />
        </Field>
        <Field label={t("Vence el", "Expires on")} error={errors.expiry}>
          <Input type="date" value={expiry} min={date} max="2199-12-31" onChange={(e) => setExpiry(e.target.value)} />
        </Field>
        <Field label={t("Contratos", "Contracts")} error={errors.contracts}>
          <DecimalInput value={contractsText} onText={setContractsText} inputMode="numeric" />
        </Field>
        <Field label={t("Multiplicador", "Multiplier")} error={errors.multiplier}>
          <DecimalInput value={multiplierText} onText={setMultiplierText} />
        </Field>
        <Field label={t("Prima por unidad", "Premium per unit")} error={errors.premium}>
          <DecimalInput value={premiumText} onText={setPremiumText} placeholder={t("3,50", "3.50")} />
        </Field>
        <Field label={t("Comisión (opcional)", "Fee (optional)")} error={errors.feeCents}>
          <AmountInput currency={currency} valueCents={feeCents} onChangeCents={setFeeCents} />
        </Field>
      </div>
      <CurrencyAndDate
        currency={currency}
        onCurrency={(next) => {
          product.changeCurrency(next);
          setFeeCents((cents) => rescaleCents(cents, currency, next));
        }}
        date={date}
        onDate={product.setDate}
        error={errors.date}
      />
      {total !== null && (
        <p className="px-1 text-sm text-fg-muted" aria-live="polite">
          {short ? t("Cobras", "You collect") : t("Pagas", "You pay")} <span className="money font-semibold text-fg">{formatMoney(total, currency, { locale })}</span>
        </p>
      )}
    </Form>
  );
}

// ───────────────────────── Metales ─────────────────────────

function MetalForm(props: ProductFormProps) {
  const { t, lang } = useI18n();
  const product = useProduct(props);
  const missing = useMissing();
  const [metal, setMetal] = useState<Metal>("gold");
  const [name, setName] = useState("");
  const [weight, setWeight] = useState("");
  const [unit, setUnit] = useState<"g" | "oz">("g");
  const [purityText, setPurityText] = useState(t("999,9", "999.9"));
  const [premium, setPremium] = useState<number | null>(null);
  const { errors, amountCents, currency, date } = product;
  const amount = parseDecimal(weight, lang);
  const fineness = parseDecimal(purityText, lang);

  const onSubmit = (e: FormEvent) =>
    void product.save(
      e,
      {
        grams: amount === null ? t("Indica el peso.", "Enter the weight.") : undefined,
        purity: fineness === null || fineness > 1000 ? t("La pureza va en milésimas, de 1 a 1000.", "Purity is in thousandths, from 1 to 1000.") : undefined,
        amountCents: missing.amount(amountCents),
      },
      () => ({
        kind: "metal",
        metal,
        name,
        grams: (amount ?? 0) * (unit === "oz" ? TROY_OUNCE_GRAMS : 1),
        purity: (fineness ?? 0) / 1000,
        amountCents: amountCents ?? 0,
        premiumCents: premium,
        currency,
        date,
      }),
    );

  return (
    <Form formId={props.formId} onSubmit={onSubmit}>
      <SegmentedControl
        options={(["gold", "silver", "platinum"] as const).map((m) => ({ value: m, label: metalLabel(m, t) }))}
        value={metal}
        onChange={setMetal}
        fullWidth
        size="sm"
        ariaLabel={t("Metal", "Metal")}
      />
      <Field label={t("Pieza (opcional)", "Item (optional)")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("Lingote de 100 g, moneda de 1 oz…", "100 g bar, 1 oz coin…")} data-autofocus="" />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label={t("Peso total", "Total weight")} error={errors.grams}>
          <DecimalInput value={weight} onText={setWeight} placeholder="100" />
        </Field>
        <Field label={t("Unidad", "Unit")}>
          <Select value={unit} onChange={(e) => setUnit(e.target.value === "oz" ? "oz" : "g")}>
            <option value="g">{t("Gramos", "Grams")}</option>
            <option value="oz">{t("Onzas troy", "Troy ounces")}</option>
          </Select>
        </Field>
      </div>
      <Field label={t("Pureza, en milésimas", "Purity, in thousandths")} error={errors.purity} hint={t("999,9 en casi todos los lingotes, 916,7 en 22 quilates, 750 en 18.", "999.9 for most bars, 916.7 for 22 carat, 750 for 18.")}>
        <DecimalInput value={purityText} onText={setPurityText} />
      </Field>
      <Field label={t("Cuánto pagaste", "What you paid")} error={errors.amountCents}>
        <AmountInput currency={currency} valueCents={amountCents} onChangeCents={product.setAmountCents} />
      </Field>
      <Field
        label={t("Premium incluido (opcional)", "Premium included (optional)")}
        error={errors.premiumCents}
        hint={t("Lo que pagaste por encima del metal. Si lo dejas vacío lo calculamos con el precio de ese día.", "What you paid over the metal’s value. Leave it blank and we’ll work it out from that day’s price.")}
      >
        <AmountInput currency={currency} valueCents={premium} onChangeCents={setPremium} />
      </Field>
      <CurrencyAndDate
        currency={currency}
        onCurrency={(next) => {
          product.changeCurrency(next);
          setPremium((cents) => rescaleCents(cents, currency, next));
        }}
        date={date}
        onDate={product.setDate}
        error={errors.date}
      />
    </Form>
  );
}
