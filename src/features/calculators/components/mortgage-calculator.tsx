"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Card, Field, Input, SegmentedControl, Select } from "@/components/ui";
import { Stat } from "@/features/investor/components/bits";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";
import { amortize, comparePrepayment, type Loan, type Plan, type PrepaymentMode, type PrepaymentResult } from "../mortgage";
import { parseShortDecimal } from "../numbers";
import { Announcer, AppNote, duration, Waiting } from "./parts";

const MAX_PRINCIPAL_CENTS = 100_000_000_00;
const MAX_RATE = 30;
const MAX_MONTHS = 600;
const MAX_FEE = 10;

type TableView = "base" | PrepaymentMode;

/** Porcentaje escrito, como proporción (3 → 0,03). null si falta o se sale del máximo. */
const readPercent = (text: string, max: number): number | null => {
  const value = parseShortDecimal(text);
  return value !== null && value <= max ? value / 100 : null;
};

const readMonths = (text: string): number | null => {
  const months = Math.round((parseShortDecimal(text) ?? 0) * 12);
  return months >= 1 && months <= MAX_MONTHS ? months : null;
};

export function MortgageCalculator() {
  const { t, locale } = useI18n();
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  // Se abre con un ejemplo: así se ve de un vistazo qué da la calculadora.
  const [principalCents, setPrincipalCents] = useState<number | null>(150_000_00);
  const [rateText, setRateText] = useState("3");
  const [yearsText, setYearsText] = useState("25");
  const [extraCents, setExtraCents] = useState<number | null>(null);
  const [afterYears, setAfterYears] = useState(0);
  const [feeText, setFeeText] = useState("");
  const [view, setView] = useState<TableView>("base");

  const rate = readPercent(rateText, MAX_RATE);
  const months = readMonths(yearsText);
  const principalOk = principalCents !== null && principalCents >= 100 && principalCents <= MAX_PRINCIPAL_CENTS;
  const loan: Loan | null = principalOk && rate !== null && months !== null ? { principalCents, rate, months } : null;
  const base = loan && amortize(loan);

  const lastAfter = months === null ? 0 : Math.floor((months - 1) / 12);
  const after = Math.min(afterYears, lastAfter);
  const fee = feeText.trim() ? readPercent(feeText, MAX_FEE) : 0;
  const compare = (mode: PrepaymentMode): PrepaymentResult | null => {
    if (!loan || !extraCents || fee === null) return null;
    const result = comparePrepayment(loan, { amountCents: extraCents, afterMonths: after * 12, mode }, fee);
    return result.plan.prepaidCents > 0 ? result : null;
  };
  const term = compare("term");
  const payment = compare("payment");
  const paidOff = term?.plan.monthlyAfterCents === 0;

  const tables: Record<TableView, Plan | null> = { base, term: term?.plan ?? null, payment: payment?.plan ?? null };
  const shown = tables[view] ? view : "base";
  const table = tables[shown];

  const summary = !base
    ? t("Faltan datos para calcular la cuota.", "Some details are missing to work out the payment.")
    : [
        t(`Cuota: ${money(base.monthlyCents)} al mes. Intereses: ${money(base.interestCents)}.`, `Payment: ${money(base.monthlyCents)} a month. Interest: ${money(base.interestCents)}.`),
        term && payment && !paidOff && t(
          `Si reduces plazo, acabas ${duration(term.monthsSaved, t)} antes. Si reduces cuota, pagas ${money(payment.plan.monthlyAfterCents)} al mes.`,
          `Shortening the term, you finish ${duration(term.monthsSaved, t)} sooner. Lowering the payment, you pay ${money(payment.plan.monthlyAfterCents)} a month.`,
        ),
        paidOff && t("Con ese adelanto terminas la hipoteca.", "That overpayment clears the mortgage."),
      ]
        .filter(Boolean)
        .join(" ");

  return (
    <Card as="section" aria-labelledby="calc-title">
      <h2 id="calc-title" className="font-display text-xl font-bold tracking-tight text-fg">
        {t("Tu hipoteca", "Your mortgage")}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">{t("Las cifras son un ejemplo: cámbialas por las tuyas.", "The figures are an example: change them to yours.")}</p>
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-[1.4fr_1fr_1fr]">
        <Field
          label={t("Lo que pides o te queda por pagar", "What you're borrowing or still owe")}
          error={principalCents !== null && !principalOk && t("Tiene que estar entre 1 € y 100 millones.", "It has to be between €1 and 100 million.")}
        >
          <AmountInput valueCents={principalCents} onChangeCents={setPrincipalCents} />
        </Field>
        <Field label={t("Interés anual, en %", "Yearly interest, in %")} error={rateText.trim() && rate === null && t(`Entre 0 y ${MAX_RATE}, por ejemplo 2,75.`, `Between 0 and ${MAX_RATE}, for example 2.75.`)}>
          <Input inputMode="decimal" autoComplete="off" value={rateText} onChange={(e) => setRateText(e.target.value)} />
        </Field>
        <Field label={t("Años", "Years")} error={yearsText.trim() && months === null && t("Entre 1 mes y 50 años.", "Between 1 month and 50 years.")}>
          <Input inputMode="decimal" autoComplete="off" value={yearsText} onChange={(e) => setYearsText(e.target.value)} />
        </Field>
      </div>

      {base ? (
        <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-5 rounded-field bg-surface-sunken p-5 sm:grid-cols-3" data-testid="mortgage-result">
          <Stat label={t("Cuota al mes", "Monthly payment")} className="[&_dd]:text-brand-fg">
            {money(base.monthlyCents)}
          </Stat>
          <Stat label={t("Intereses en total", "Total interest")}>{money(base.interestCents)}</Stat>
          <Stat label={t("Pagas en total", "Total you pay")}>{money(base.interestCents + (loan?.principalCents ?? 0))}</Stat>
        </dl>
      ) : (
        <div className="mt-6">
          <Waiting>{t("Rellena los tres datos y verás la cuota.", "Fill in the three fields to see the payment.")}</Waiting>
        </div>
      )}

      <fieldset className="mt-8 min-w-0 border-t border-line pt-6">
        <legend className="float-left w-full font-display text-xl font-bold tracking-tight text-fg">{t("¿Y si adelantas dinero?", "What if you overpay?")}</legend>
        <div className="clear-both grid grid-cols-1 gap-5 pt-4 sm:grid-cols-[1.2fr_1.2fr_0.9fr]">
          <Field label={t("Cuánto adelantas", "How much you overpay")}>
            <AmountInput valueCents={extraCents} onChangeCents={setExtraCents} />
          </Field>
          <Field label={t("Cuándo", "When")}>
            <Select value={after} onChange={(e) => setAfterYears(Number(e.target.value))}>
              {Array.from({ length: lastAfter + 1 }, (_, year) => (
                <option key={year} value={year}>
                  {year === 0 ? t("Ahora", "Now") : t(`Dentro de ${duration(year * 12, t)}`, `In ${duration(year * 12, t)}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t("Comisión, en %", "Fee, in %")}
            hint={t("Si tu contrato la tiene.", "If your contract has one.")}
            error={fee === null && t(`Entre 0 y ${MAX_FEE}, por ejemplo 0,15.`, `Between 0 and ${MAX_FEE}, for example 0.15.`)}
          >
            <Input inputMode="decimal" autoComplete="off" placeholder="0" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
          </Field>
        </div>
      </fieldset>

      {term && payment && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="prepayment-result">
          {paidOff ? (
            <Option title={t("Terminas la hipoteca", "You clear the mortgage")} result={term} className="sm:col-span-2">
              <Stat label={t("Lo que debes en ese momento", "What you owe at that point")}>{money(term.plan.prepaidCents)}</Stat>
            </Option>
          ) : (
            <>
              <Option title={t("Reducir plazo", "Shorten the term")} result={term}>
                <Stat label={t("Acabas antes", "You finish sooner by")} note={t(`Sigues pagando ${money(term.plan.monthlyAfterCents)} al mes.`, `You keep paying ${money(term.plan.monthlyAfterCents)} a month.`)}>
                  {duration(term.monthsSaved, t)}
                </Stat>
              </Option>
              <Option title={t("Reducir cuota", "Lower the payment")} result={payment}>
                <Stat
                  label={t("Nueva cuota al mes", "New monthly payment")}
                  note={t(
                    `Son ${money(payment.plan.monthlyCents - payment.plan.monthlyAfterCents)} menos. El plazo no cambia.`,
                    `That's ${money(payment.plan.monthlyCents - payment.plan.monthlyAfterCents)} less. The term stays the same.`,
                  )}
                >
                  {money(payment.plan.monthlyAfterCents)}
                </Stat>
              </Option>
            </>
          )}
        </div>
      )}

      {table && (
        <details className="group mt-6 rounded-field border border-line">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-field px-4 font-display font-semibold text-fg [&::-webkit-details-marker]:hidden">
            {t("Cuadro de amortización por años", "Year-by-year repayment table")}
            <ChevronDown aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="border-t border-line p-3 sm:p-4">
            {term && payment && (
              <SegmentedControl<TableView>
                fullWidth
                size="sm"
                className="mb-3"
                ariaLabel={t("Qué cuadro quieres ver", "Which table to show")}
                value={shown}
                onChange={setView}
                options={
                  paidOff
                    ? [
                        { value: "base", label: t("Sin adelantar", "No overpaying") },
                        { value: "term", label: t("Con el adelanto", "Overpaying") },
                      ]
                    : [
                        { value: "base", label: t("Sin adelantar", "No overpaying") },
                        { value: "term", label: t("Menos plazo", "Shorter term") },
                        { value: "payment", label: t("Menos cuota", "Lower payment") },
                      ]
                }
              />
            )}
            <YearTable plan={table} locale={locale} />
          </div>
        </details>
      )}

      <AppNote>
        {t(
          `En ${site.name} puedes apuntar la cuota como gasto fijo y ver cuánto te queda cada mes después de pagarla.`,
          `In ${site.name} you can add the payment as a recurring expense and see what's left each month after paying it.`,
        )}
      </AppNote>
      <Announcer text={summary} />
    </Card>
  );
}

function Option({ title, result, className, children }: { title: string; result: PrepaymentResult; className?: string; children: ReactNode }) {
  const { t, locale } = useI18n();
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const { savedCents, feeCents } = result;
  return (
    <div className={`rounded-field bg-surface-sunken p-5 ${className ?? ""}`}>
      <h3 className="font-display font-bold text-fg">{title}</h3>
      <dl className="mt-3 space-y-4">
        {children}
        {savedCents >= 0 ? (
          <Stat label={t("Te ahorras en intereses", "You save in interest")} note={feeCents > 0 && t(`Ya restada la comisión de ${money(feeCents)}.`, `After the ${money(feeCents)} fee.`)}>
            {money(savedCents)}
          </Stat>
        ) : (
          <Stat label={t("Te cuesta", "It costs you")} note={t(`La comisión es de ${money(feeCents)}, más de lo que ahorras en intereses.`, `The fee is ${money(feeCents)}, more than you save in interest.`)}>
            {money(-savedCents)}
          </Stat>
        )}
      </dl>
    </div>
  );
}

function YearTable({ plan, locale }: { plan: Plan; locale: string }) {
  const { t } = useI18n();
  const euros = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
  const show = (cents: number) => euros.format(cents / 100);
  const cell = "money py-2 text-right whitespace-nowrap";
  return (
    <>
      <table className="w-full table-fixed border-collapse text-[13px] text-fg sm:text-sm">
        <caption className="sr-only">{t("Intereses, capital y deuda de cada año", "Interest, capital and debt for each year")}</caption>
        <thead>
          <tr className="border-b border-line text-fg-muted">
            {[t("Año", "Year"), t("Intereses", "Interest"), t("Capital", "Capital"), t("Te queda", "Left to pay")].map((name, i) => (
              <th key={name} scope="col" className={`py-2 font-medium ${i === 0 ? "w-[13%] text-left" : "text-right"}`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {plan.years.map((row) => (
            <tr key={row.year} className="border-b border-line/60 align-top last:border-0">
              <th scope="row" className="py-2 text-left font-medium">
                {row.year}
              </th>
              <td className={cell}>{show(row.interestCents)}</td>
              <td className={cell}>
                {show(row.principalCents)}
                {row.prepaidCents > 0 && <span className="block text-brand-fg">+ {show(row.prepaidCents)}</span>}
              </td>
              <td className={cell}>{show(row.pendingCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[13px] leading-relaxed text-fg-subtle">
        {t("Años contados desde la primera cuota. Cifras redondeadas a euros.", "Years count from the first payment. Figures rounded to euros.")}
        {plan.prepaidCents > 0 && t(" Lo que lleva un + es el dinero que adelantas.", " The figure with a + is the money you overpay.")}
      </p>
    </>
  );
}
