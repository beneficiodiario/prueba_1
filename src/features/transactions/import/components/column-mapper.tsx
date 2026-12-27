"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Card, CardDescription, CardTitle, Checkbox, Field, SegmentedControl, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { detectValues, isComplete, type ColumnMap, type ColumnRole, type FileTable, type ImportFormat } from "../detect";
import type { DateOrder, DecimalMark } from "../values";

const OPTIONAL: readonly ColumnRole[] = ["time", "note", "kind", "category", "method", "tax", "currency", "account", "tags", "balance", "status"];
const VALUE_ROLES: readonly ColumnRole[] = ["date", "amount", "debit", "credit"];
const MAX_OPTION = 48;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Qué es cada columna y cómo se leen fechas e importes. Cerrado muestra un resumen; abierto, se corrige. */
export function ColumnMapper({
  table,
  separator,
  format,
  signed,
  onChange,
}: {
  table: FileTable;
  separator: string | null;
  format: ImportFormat;
  /** Gasto o ingreso sale del signo del importe. */
  signed: boolean;
  onChange: (format: ImportFormat) => void;
}) {
  const { t } = useI18n();
  const { columns } = format;
  const [open, setOpen] = useState(!isComplete(columns));
  const [split, setSplit] = useState(columns.amount === undefined && (columns.debit !== undefined || columns.credit !== undefined));

  const names: Record<ColumnRole, string> = {
    date: t("Fecha", "Date"),
    time: t("Hora", "Time"),
    concept: t("Concepto", "Description"),
    amount: t("Importe", "Amount"),
    debit: t("Cargo", "Money out"),
    credit: t("Abono", "Money in"),
    balance: t("Saldo", "Balance"),
    note: t("Nota", "Note"),
    kind: t("Tipo (gasto o ingreso)", "Type (expense or income)"),
    category: t("Categoría", "Category"),
    method: t("Método de pago", "Payment method"),
    tax: t("IVA", "VAT"),
    currency: t("Moneda", "Currency"),
    account: t("Cuenta", "Account"),
    tags: t("Etiquetas", "Tags"),
    status: t("Estado", "Status"),
  };
  const columnName = (index: number) => table.header?.[index]?.trim() || t(`Columna ${index + 1}`, `Column ${index + 1}`);
  const optionLabel = (index: number) => {
    const example = table.rows.slice(0, 20).find((row) => row.cells[index])?.cells[index];
    return clip(example ? `${columnName(index)} (${example})` : columnName(index), MAX_OPTION);
  };

  const setColumns = (next: ColumnMap) => {
    // Lo elegido a mano se conserva mientras las fechas y los importes salgan de las mismas columnas.
    const same = VALUE_ROLES.every((role) => next[role] === columns[role]);
    onChange(same ? { ...format, columns: next } : { columns: next, ...detectValues(table, next, separator) });
  };
  const setColumn = (role: ColumnRole, index: number | undefined) => {
    // Una columna solo hace un papel: si ya tenía otro, lo pierde.
    const others = Object.entries(columns).filter(([other, column]) => other !== role && column !== index);
    setColumns({ ...Object.fromEntries(others), ...(index === undefined ? {} : { [role]: index }) });
  };
  const changeSplit = (next: boolean) => {
    if (next === split) return;
    setSplit(next);
    const { amount, debit, credit, ...rest } = columns;
    const main = amount ?? debit ?? credit;
    setColumns(main === undefined ? rest : { ...rest, [next ? "debit" : "amount"]: main });
  };

  const columnField = (role: ColumnRole, emptyLabel: string) => (
    <Field key={role} label={names[role]}>
      <Select value={columns[role] ?? ""} onChange={(e) => setColumn(role, e.target.value === "" ? undefined : Number(e.target.value))}>
        <option value="">{emptyLabel}</option>
        {Array.from({ length: table.columnCount }, (_, i) => (
          <option key={i} value={i}>
            {optionLabel(i)}
          </option>
        ))}
      </Select>
    </Field>
  );
  const choose = t("Elige una columna", "Choose a column");
  const none = t("No está en el archivo", "Not in the file");
  const summary = (["date", "concept", "amount", "debit", "credit"] as const).filter((role) => columns[role] !== undefined);

  return (
    <Card as="section" padding="none">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-4 rounded-card p-5 text-left transition-colors hover:bg-surface-sunken/60 sm:px-6"
        >
          <span className="min-w-0">
            <span className="block font-display text-lg font-bold leading-snug tracking-tight">{t("Columnas del archivo", "File columns")}</span>
            <span className="mt-0.5 block font-sans text-sm font-normal text-fg-muted">
              {summary.length > 0
                ? summary.map((role) => `${names[role]}: ${clip(columnName(columns[role] as number), 28)}`).join(" · ")
                : t("No hemos reconocido las columnas.", "We didn't recognise the columns.")}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 font-sans text-sm font-medium text-brand-fg">
            {open ? t("Cerrar", "Close") : t("Corregir", "Correct")}
            <ChevronDown aria-hidden className={cn("size-[18px] transition-transform duration-200 ease-out-quart", open && "rotate-180")} />
          </span>
        </button>
      </h2>
      {open && (
        <div className="flex flex-col gap-5 px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {columnField("date", choose)}
            {columnField("concept", none)}
          </div>
          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel={t("Cómo vienen los importes", "How amounts are laid out")}
              fullWidth
              className="sm:w-fit"
              value={split ? "split" : "single"}
              onChange={(value) => changeSplit(value === "split")}
              options={[
                { value: "single", label: t("Un importe", "One amount") },
                { value: "split", label: t("Cargo y abono", "Out and in") },
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">{split ? [columnField("debit", choose), columnField("credit", choose)] : columnField("amount", choose)}</div>
            {!split && signed && columns.amount !== undefined && (
              <Checkbox
                checked={format.positiveIsExpense}
                onCheckedChange={(positiveIsExpense) => onChange({ ...format, positiveIsExpense })}
                label={t("Los importes positivos son gastos", "Positive amounts are expenses")}
                description={t("Pasa en algunos extractos de tarjeta.", "This happens in some card statements.")}
              />
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Formato de fecha", "Date format")}>
              <Select value={format.dateOrder} onChange={(e) => onChange({ ...format, dateOrder: e.target.value as DateOrder })}>
                <option value="dmy">{t("Día, mes y año (31/12/2026)", "Day, month, year (31/12/2026)")}</option>
                <option value="mdy">{t("Mes, día y año (12/31/2026)", "Month, day, year (12/31/2026)")}</option>
                <option value="ymd">{t("Año, mes y día (2026-12-31)", "Year, month, day (2026-12-31)")}</option>
              </Select>
            </Field>
            <Field label={t("Decimales", "Decimals")}>
              <Select value={format.decimal} onChange={(e) => onChange({ ...format, decimal: e.target.value as DecimalMark })}>
                <option value=",">{t("Con coma (1.234,56)", "Comma (1.234,56)")}</option>
                <option value=".">{t("Con punto (1,234.56)", "Point (1,234.56)")}</option>
              </Select>
            </Field>
          </div>
          <details className="group rounded-card bg-surface-sunken/60">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-4 text-sm font-medium text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
              {t("Más columnas", "More columns")}
              <ChevronDown aria-hidden className="size-[18px] transition-transform duration-200 ease-out-quart group-open:rotate-180" />
            </summary>
            <div className="grid gap-4 px-4 pb-4 pt-1 sm:grid-cols-2 [&_select]:bg-surface">{OPTIONAL.map((role) => columnField(role, none))}</div>
          </details>
        </div>
      )}
    </Card>
  );
}

/** Pregunta visible cuando casi todo viene en positivo y el archivo no dice si entra o sale. */
export function PositiveMeaning({ positiveIsExpense, onChange }: { positiveIsExpense: boolean; onChange: (positiveIsExpense: boolean) => void }) {
  const { t } = useI18n();
  const title = t("¿Qué son los importes en positivo?", "What are the positive amounts?");
  return (
    <Card as="section" variant="sunken" className="flex flex-col gap-3">
      <div>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {t(
            "El archivo no dice si el dinero entra o sale. En una tarjeta suelen ser gastos y en una cuenta, ingresos.",
            "The file doesn't say whether the money comes in or goes out. On a card they're usually expenses, and in an account, income.",
          )}
        </CardDescription>
      </div>
      <SegmentedControl
        ariaLabel={title}
        fullWidth
        className="sm:w-fit"
        value={positiveIsExpense ? "expense" : "income"}
        onChange={(value) => onChange(value === "expense")}
        options={[
          { value: "expense", label: t("Gastos", "Expenses") },
          { value: "income", label: t("Ingresos", "Income") },
        ]}
      />
    </Card>
  );
}

/** Aviso cuando falta por decir qué columna es la fecha o el importe. */
export function MissingColumns() {
  const { t } = useI18n();
  return (
    <Card variant="sunken" role="status">
      <CardTitle>{t("Falta un dato", "One thing missing")}</CardTitle>
      <CardDescription>{t("Dinos qué columna es la fecha y cuál el importe para ver los movimientos.", "Tell us which column is the date and which is the amount to see the transactions.")}</CardDescription>
    </Card>
  );
}
