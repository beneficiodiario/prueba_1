"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Card, Field, IconButton, Input, SegmentedControl, Select, Textarea } from "@/components/ui";
import { Stat } from "@/features/investor/components/bits";
import { cn } from "@/lib/cn";
import { formatDate, type ISODate } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { formatMoney, formatUnits } from "@/lib/money";
import { site } from "@/lib/site";
import {
  fifoReport,
  MAX_TRADES,
  parsePastedTrades,
  readTrades,
  type HoldingKind,
  type PastedTrades,
  type PasteProblem,
  type TradeDraft,
  type TradeErrors,
  type TradeField,
  type TradeProblem,
  type TradeSide,
  type TradeYear,
} from "../trades";
import { Announcer, AppNote, Callout, Waiting } from "./parts";

type Sale = TradeYear["sales"][number];

/** Líneas con error que se enseñan al pegar: con más, lo raro es el formato entero. */
const MAX_SHOWN_PROBLEMS = 5;

const blankRow = (id: string, side: TradeSide): TradeDraft => ({ id, date: "", side, units: "", amountCents: null, feeCents: null });
const isUntouched = (row: TradeDraft): boolean => !row.date && !row.units && row.amountCents === null && row.feeCents === null;

const EXAMPLE: Omit<TradeDraft, "id">[] = [
  { date: "2024-01-10", side: "buy", units: "10", amountCents: 1_000_00, feeCents: 10_00 },
  { date: "2024-03-05", side: "buy", units: "10", amountCents: 1_500_00, feeCents: 15_00 },
  { date: "2025-06-10", side: "sell", units: "15", amountCents: 2_400_00, feeCents: 12_00 },
];

const PASTE_SAMPLE = "10/01/2024;compra;10;1000;10\n05/03/2024;compra;10;1500;15\n10/06/2025;venta;15;2400;12";
const PASTE_SAMPLE_EN = "10/01/2024;buy;10;1000;10\n05/03/2024;buy;10;1500;15\n10/06/2025;sell;15;2400;12";

export function FifoCalculator({ today }: { today: ISODate }) {
  const i18n = useI18n();
  const { t, lang, locale } = i18n;
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const [kind, setKind] = useState<HoldingKind>("listed");
  const [rows, setRows] = useState<TradeDraft[]>(() => [blankRow("1", "buy"), blankRow("2", "sell")]);
  const [removed, setRemoved] = useState<TradeDraft[] | null>(null);
  /** Fila en la que se está escribiendo: sus errores esperan a que se salga de ella. */
  const [editing, setEditing] = useState<string | null>(null);
  const lastId = useRef(2);
  const list = useRef<HTMLOListElement>(null);
  const newId = () => String(++lastId.current);

  const { ops, errors } = readTrades(rows, lang);
  const report = fifoReport(ops, kind, today);
  const pending = [...errors.keys()].filter((id) => id !== editing).length;
  const full = rows.length >= MAX_TRADES;
  const empty = rows.every(isUntouched);

  const change = (id: string, patch: Partial<TradeDraft>) => {
    setRemoved(null);
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  /** Lleva el foco a la fila que toca cuando React ya la ha pintado. */
  const focusRow = (index: number) => {
    requestAnimationFrame(() => list.current?.children[index]?.querySelector<HTMLElement>("input")?.focus());
  };

  const add = () => {
    setRemoved(null);
    setRows([...rows, blankRow(newId(), "buy")]);
    focusRow(rows.length);
  };

  const remove = (id: string) => {
    const index = rows.findIndex((row) => row.id === id);
    setRemoved(rows);
    setRows(rows.length === 1 ? [blankRow(newId(), "buy")] : rows.filter((row) => row.id !== id));
    focusRow(Math.max(0, Math.min(index, rows.length - 2)));
  };

  const append = (trades: readonly Omit<TradeDraft, "id">[]) => {
    setRemoved(null);
    setRows([...rows.filter((row) => !isUntouched(row)), ...trades.map((trade) => ({ ...trade, id: newId() }))]);
  };

  const summary = report.years
    .map((group) =>
      group.gainCents >= 0
        ? t(`En ${group.year} ganas ${money(group.gainCents)}.`, `In ${group.year} you make ${money(group.gainCents)}.`)
        : t(`En ${group.year} pierdes ${money(-group.gainCents)}.`, `In ${group.year} you lose ${money(-group.gainCents)}.`),
    )
    .join(" ");

  return (
    <Card as="section" aria-labelledby="calc-title">
      <h2 id="calc-title" className="font-display text-xl font-bold tracking-tight text-fg">
        {t("Tus compras y ventas", "Your buys and sells")}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        {t("De un solo valor o una sola moneda cada vez, y con los importes en euros.", "One security or coin at a time, with amounts in euros.")}
      </p>

      <Field
        className="mt-5"
        label={t("Qué has vendido", "What you sold")}
        hint={t("Decide el plazo de la norma de recompra: dos meses para acciones, ETF y fondos que cotizan en la UE, y un año para lo demás.", "This sets the period for the repurchase rule: two months for shares, ETFs and funds listed in the EU, and a year for the rest.")}
      >
        <Select value={kind} onChange={(e) => setKind(e.target.value as HoldingKind)}>
          <option value="listed">{t("Valores que cotizan en la UE", "Securities listed in the EU")}</option>
          <option value="unlisted">{t("Otros valores", "Other securities")}</option>
          <option value="crypto">{t("Criptomonedas", "Crypto")}</option>
        </Select>
      </Field>

      <PasteBox room={MAX_TRADES - rows.filter((row) => !isUntouched(row)).length} onAdd={append} />

      <ol ref={list} className="mt-5 flex flex-col gap-4">
        {rows.map((row, index) => (
          <TradeRow
            key={row.id}
            row={row}
            number={index + 1}
            today={today}
            errors={editing === row.id ? undefined : errors.get(row.id)}
            onChange={(patch) => change(row.id, patch)}
            onRemove={() => remove(row.id)}
            onFocusChange={(inside) => setEditing((current) => (inside ? row.id : current === row.id ? null : current))}
          />
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="soft" size="sm" leftIcon={<Plus aria-hidden />} onClick={add} disabled={full}>
          {t("Añadir operación", "Add a trade")}
        </Button>
        {empty ? (
          <Button variant="ghost" size="sm" onClick={() => append(EXAMPLE)}>
            {t("Ver un ejemplo", "See an example")}
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRemoved(rows);
              setRows([blankRow(newId(), "buy"), blankRow(newId(), "sell")]);
            }}
          >
            {t("Borrar todo", "Clear all")}
          </Button>
        )}
        {removed && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRows(removed);
              setRemoved(null);
            }}
          >
            {t("Deshacer", "Undo")}
          </Button>
        )}
      </div>
      {full && <p className="mt-2 text-sm text-fg-muted">{t(`Caben ${MAX_TRADES} operaciones.`, `There's room for ${MAX_TRADES} trades.`)}</p>}

      <div className="mt-8 border-t border-line pt-6" data-testid="fifo-result">
        <h2 className="font-display text-xl font-bold tracking-tight text-fg">{t("Resultado", "Result")}</h2>
        <div className="mt-4 flex flex-col gap-5">
          {pending > 0 && (
            <Callout>
              {pending === 1
                ? t("Hay una operación sin terminar o con un dato que corregir. No entra en el resultado.", "One trade is unfinished or has something to fix. It isn't included in the result.")
                : t(`Hay ${pending} operaciones sin terminar o con algún dato que corregir. No entran en el resultado.`, `${pending} trades are unfinished or have something to fix. They aren't included in the result.`)}
            </Callout>
          )}
          {report.years.length === 0 ? (
            <Waiting>
              {ops.length === 0
                ? t("Apunta tus compras y al menos una venta para ver el resultado.", "Enter your buys and at least one sale to see the result.")
                : t("Falta alguna venta: hasta que no vendes, no hay ganancia ni pérdida.", "Add a sale: until you sell, there's no gain or loss.")}
            </Waiting>
          ) : (
            report.years.map((group) => <YearResult key={group.year} group={group} kind={kind} i18n={i18n} />)
          )}
          {report.years.length > 0 && report.openUnits > 0 && (
            <p className="text-[15px] text-fg-muted">
              {t(
                `Te quedan ${formatUnits(report.openUnits, locale)} unidades sin vender, que costaron ${money(report.openCostCents)}.`,
                `You have ${formatUnits(report.openUnits, locale)} units left, which cost ${money(report.openCostCents)}.`,
              )}
            </p>
          )}
        </div>
      </div>

      <AppNote>
        {t(
          `En ${site.name} apuntas tus compras y ventas una vez y ves lo que valen hoy tus inversiones.`,
          `In ${site.name} you enter your buys and sells once and see what your investments are worth today.`,
        )}
      </AppNote>
      <Announcer text={summary} />
    </Card>
  );
}

function problemText(field: TradeField, problem: TradeProblem, { t }: I18n): string {
  if (problem === "missing") return field === "date" ? t("Falta la fecha.", "The date is missing.") : field === "units" ? t("Faltan las unidades.", "The units are missing.") : t("Falta el importe.", "The amount is missing.");
  if (problem === "ambiguous") return t("¿Son miles o decimales? Escribe 1234 o 1,234.", "Is that thousands or decimals? Write 1234 or 1.234.");
  if (problem === "fee-too-high") return t("Es más que lo que cobras.", "It's more than you received.");
  return field === "date" ? t("Esa fecha no vale.", "That date isn't valid.") : t("Tiene que ser un número mayor que cero.", "It has to be a number above zero.");
}

interface TradeRowProps {
  row: TradeDraft;
  number: number;
  today: ISODate;
  errors: TradeErrors | undefined;
  onChange: (patch: Partial<TradeDraft>) => void;
  onRemove: () => void;
  onFocusChange: (inside: boolean) => void;
}

function TradeRow({ row, number, today, errors, onChange, onRemove, onFocusChange }: TradeRowProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const error = (field: TradeField) => {
    const problem = errors?.[field];
    return problem && problemText(field, problem, i18n);
  };
  const name = t(`Operación ${number}`, `Trade ${number}`);
  return (
    <li>
      <fieldset
        className="min-w-0 rounded-field border border-line p-4"
        onFocus={() => onFocusChange(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) onFocusChange(false);
        }}
      >
        <legend className="sr-only">{name}</legend>
        <div className="flex items-center justify-between gap-3">
          <SegmentedControl<TradeSide>
            size="sm"
            ariaLabel={t(`${name}: compra o venta`, `${name}: buy or sell`)}
            value={row.side}
            onChange={(side) => onChange({ side })}
            options={[
              { value: "buy", label: t("Compra", "Buy") },
              { value: "sell", label: t("Venta", "Sell") },
            ]}
          />
          <IconButton aria-label={t(`Quitar la operación ${number}`, `Remove trade ${number}`)} onClick={onRemove}>
            <Trash2 aria-hidden className="size-[18px]" />
          </IconButton>
        </div>
        <div className="mt-3 grid grid-cols-[1.25fr_1fr] gap-x-3 gap-y-4 sm:grid-cols-[1.15fr_0.9fr_1.1fr_1fr]">
          <Field label={t("Fecha", "Date")} error={error("date")} className="min-w-0">
            <Input type="date" min="1970-01-01" max={today} value={row.date} onChange={(e) => onChange({ date: e.target.value })} className="px-2.5" />
          </Field>
          <Field label={t("Unidades", "Units")} error={error("units")} className="min-w-0">
            <Input inputMode="decimal" autoComplete="off" value={row.units} onChange={(e) => onChange({ units: e.target.value })} />
          </Field>
          <Field label={t("Importe", "Amount")} error={error("amount")} className="min-w-0">
            <AmountInput valueCents={row.amountCents} onChangeCents={(amountCents) => onChange({ amountCents })} />
          </Field>
          <Field label={t("Comisión", "Fee")} error={error("fee")} className="min-w-0">
            <AmountInput valueCents={row.feeCents} onChangeCents={(feeCents) => onChange({ feeCents })} />
          </Field>
        </div>
      </fieldset>
    </li>
  );
}

function pasteProblemText(problem: PasteProblem, { t }: I18n): string {
  const texts: Record<PasteProblem, string> = {
    columns: t("no tiene las cuatro o cinco columnas", "doesn't have four or five columns"),
    date: t("no se entiende la fecha", "the date can't be read"),
    side: t("no dice si es compra o venta", "it doesn't say buy or sell"),
    units: t("no se entienden las unidades", "the units can't be read"),
    ambiguous: t("las unidades pueden ser miles o decimales: escribe 1234 o 1,234", "the units could be thousands or decimals: write 1234 or 1.234"),
    amount: t("no se entiende el importe", "the amount can't be read"),
    fee: t("no se entiende la comisión", "the fee can't be read"),
  };
  return texts[problem];
}

/** Pegar varias operaciones de golpe. O entran todas o ninguna, y dice qué línea falla. */
function PasteBox({ room, onAdd }: { room: number; onAdd: (trades: PastedTrades["trades"]) => void }) {
  const i18n = useI18n();
  const { t, lang } = i18n;
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; lines: string[] } | null>(null);

  const read = () => {
    const { trades, problems } = parsePastedTrades(text, lang);
    if (problems.length > 0) {
      const lines = problems.slice(0, MAX_SHOWN_PROBLEMS).map(({ line, problem }) => t(`Línea ${line}: ${pasteProblemText(problem, i18n)}.`, `Line ${line}: ${pasteProblemText(problem, i18n)}.`));
      const more = problems.length - lines.length;
      if (more > 0) lines.push(t(`Y ${more} más.`, `And ${more} more.`));
      return setMessage({ ok: false, lines });
    }
    if (trades.length === 0) return setMessage({ ok: false, lines: [t("No hay ninguna operación que añadir.", "There are no trades to add.")] });
    if (trades.length > room) return setMessage({ ok: false, lines: [t(`Solo caben ${room} operaciones más.`, `There's only room for ${room} more trades.`)] });
    onAdd(trades);
    setText("");
    setMessage({ ok: true, lines: [trades.length === 1 ? t("Añadida una operación.", "One trade added.") : t(`Añadidas ${trades.length} operaciones.`, `${trades.length} trades added.`)] });
  };

  return (
    <details className="mt-5 rounded-field border border-line">
      <summary className="flex min-h-12 cursor-pointer items-center rounded-field px-4 font-display text-[15px] font-semibold text-brand-fg">{t("Pegar varias de golpe", "Paste several at once")}</summary>
      <div className="flex flex-col gap-3 border-t border-line p-4">
        <Field
          label={t("Una operación por línea", "One trade per line")}
          hint={t(
            "En este orden: fecha, compra o venta, unidades, importe sin comisión y comisión. Vale copiarlo de una hoja de cálculo. Si lo escribes, separa con punto y coma.",
            "In this order: date (day first), buy or sell, units, amount without the fee, and fee. You can copy it from a spreadsheet. If you type it, use semicolons.",
          )}
          error={message && !message.ok && <span className="whitespace-pre-line">{message.lines.join("\n")}</span>}
        >
          <Textarea rows={4} spellCheck={false} autoComplete="off" className="font-mono text-sm" placeholder={t(PASTE_SAMPLE, PASTE_SAMPLE_EN)} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={read} disabled={!text.trim()}>
            {t("Añadir estas operaciones", "Add these trades")}
          </Button>
          <p role="status" className={cn("text-sm text-fg-muted", message && !message.ok && "sr-only")}>
            {message?.lines.join(" ")}
          </p>
        </div>
      </div>
    </details>
  );
}

function YearResult({ group, kind, i18n }: { group: TradeYear; kind: HoldingKind; i18n: I18n }) {
  const { t, locale } = i18n;
  const gain = group.gainCents >= 0;
  return (
    <section className="rounded-field bg-surface-sunken p-4 sm:p-5">
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-display text-lg font-bold text-fg">{group.year}</span>
        <span className={cn("money text-xl font-extrabold tracking-[-0.03em]", gain ? "text-success-fg" : "text-danger-fg")}>
          {gain ? t("Ganas", "You make") : t("Pierdes", "You lose")} {formatMoney(Math.abs(group.gainCents), "EUR", { locale })}
        </span>
      </h3>
      <ul className="mt-3 divide-y divide-line">
        {group.sales.map((sale) => (
          <SaleResult key={sale.opId} sale={sale} kind={kind} i18n={i18n} />
        ))}
      </ul>
    </section>
  );
}

function SaleResult({ sale, kind, i18n }: { sale: Sale; kind: HoldingKind; i18n: I18n }) {
  const { t, locale } = i18n;
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const units = (value: number) => formatUnits(value, locale);
  const day = (iso: ISODate) => formatDate(iso, "medium", locale);
  const gain = sale.gainCents >= 0;
  return (
    <li className="flex flex-col gap-3 py-4 last:pb-0">
      <h4 className="font-display font-semibold text-fg">{t(`${day(sale.date)}: vendes ${units(sale.units)}`, `${day(sale.date)}: you sell ${units(sale.units)}`)}</h4>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Stat label={t("Cobras", "You receive")} className="[&_dd]:text-lg">
          {money(sale.proceedsCents)}
        </Stat>
        <Stat label={t("Te costó", "It cost you")} className="[&_dd]:text-lg">
          {money(sale.costCents)}
        </Stat>
        <Stat label={gain ? t("Ganas", "You make") : t("Pierdes", "You lose")} className={gain ? "[&_dd]:text-lg [&_dd]:text-success-fg" : "[&_dd]:text-lg [&_dd]:text-danger-fg"}>
          {money(Math.abs(sale.gainCents))}
        </Stat>
      </dl>
      {sale.lots.length > 0 && (
        <div className="text-sm text-fg-muted">
          <p>{t("Sale de estas compras:", "It comes from these buys:")}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-brand-fg">
            {sale.lots.map((lot) => (
              <li key={lot.buyId}>{t(`${units(lot.units)} del ${day(lot.date)}, que costaron ${money(lot.costCents)}`, `${units(lot.units)} from ${day(lot.date)}, which cost ${money(lot.costCents)}`)}</li>
            ))}
          </ul>
        </div>
      )}
      {sale.missingUnits > 0 && (
        <Callout>
          {t(
            `Faltan compras para ${units(sale.missingUnits)} unidades. Cuentan con coste cero, así que la ganancia real será menor cuando las añadas.`,
            `There are no buys for ${units(sale.missingUnits)} units. They count as costing nothing, so the real gain will be lower once you add them.`,
          )}
        </Callout>
      )}
      <RebuyNote sale={sale} kind={kind} i18n={i18n} />
    </li>
  );
}

function RebuyNote({ sale: { rebuy }, kind, i18n: { t, locale } }: { sale: Sale; kind: HoldingKind; i18n: I18n }) {
  const count = formatUnits(rebuy.units, locale);
  if (rebuy.units > 0) {
    if (kind === "crypto") {
      return (
        <Callout>
          {t(
            `Compraste otra vez ${count} unidades en el año siguiente. No hemos encontrado un criterio oficial que aclare si en criptomonedas eso retrasa la pérdida: consúltalo antes de restarla.`,
            `You bought ${count} units again within a year. We haven't found official guidance on whether that delays the loss for crypto: check before deducting it.`,
          )}
        </Callout>
      );
    }
    const window = kind === "listed" ? t("dos meses", "two months") : t("un año", "a year");
    return (
      <Callout>
        {t(
          `Compraste ${count} unidades iguales a menos de ${window} de esta venta y seguían en tu cartera al acabar el año. Por la norma de recompra, declaras la pérdida, pero la parte de esas unidades no se resta hasta que las vendas.`,
          `You bought ${count} identical units within ${window} of this sale and still had them at the end of the year. Under the repurchase rule you declare the loss, but the part for those units isn't deducted until you sell them.`,
        )}
      </Callout>
    );
  }
  if (!rebuy.openUntil) return null;
  const until = formatDate(rebuy.openUntil, "medium", locale);
  return (
    <Callout tone="neutral">
      {kind === "crypto"
        ? t(`Si vuelves a comprar hasta el ${until}, puede que esta pérdida no se reste todavía.`, `If you buy again up to ${until}, you may not be able to deduct this loss yet.`)
        : t(`Si compras lo mismo hasta el ${until}, esta pérdida no se restará todavía.`, `If you buy the same thing up to ${until}, you won't be able to deduct this loss yet.`)}
    </Callout>
  );
}
