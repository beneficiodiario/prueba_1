"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input, SegmentedControl, Select, Sheet, toast } from "@/components/ui";
import { FormAlert } from "@/features/auth/form-alert";
import { todayISO } from "@/lib/dates";
import { downloadFile } from "@/lib/download";

type Choice = "all" | "year" | "range";

/** Años que se ofrecen; para algo más antiguo están las dos fechas. */
const YEARS = 10;
const FORM_ID = "excel-form";

/** Elige qué periodo cubre el Excel y lo descarga. */
export function ExcelExportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [thisYear] = useState(() => Number(todayISO().slice(0, 4)));
  const [choice, setChoice] = useState<Choice>("all");
  const [year, setYear] = useState(String(thisYear));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<{ field: "from" | "to"; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function change(apply: () => void) {
    apply();
    setProblem(null);
    setError(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    const params = new URLSearchParams({ format: "xlsx" });
    if (choice === "range") {
      if (!from || !to) return setProblem({ field: from ? "to" : "from", text: t("Elige una fecha.", "Choose a date.") });
      if (from > to) return setProblem({ field: "to", text: t("Tiene que ser igual o posterior a la primera.", "It has to be the same day or later.") });
    }
    if (choice !== "all") {
      params.set("from", choice === "year" ? `${year}-01-01` : from);
      params.set("to", choice === "year" ? `${year}-12-31` : to);
    }
    setError(null);
    setLoading(true);
    const failure = await downloadFile(`/api/export?${params}`, "datos.xlsx", t);
    setLoading(false);
    if (failure) return setError(failure);
    toast.success(t("Tu Excel está listo", "Your Excel file is ready"));
    onClose();
  }

  const problemOf = (field: "from" | "to") => (problem?.field === field ? problem.text : undefined);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("Descargar en Excel", "Download as Excel")}
      footer={
        <Button type="submit" form={FORM_ID} fullWidth loading={loading}>
          {t("Descargar Excel", "Download Excel")}
        </Button>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-fg-muted">
          {t(
            "Un solo archivo con una hoja para cada cosa: movimientos, cuentas, recurrentes, objetivos, inversiones y lo demás que tengas.",
            "A single file with a sheet for each thing: transactions, accounts, recurring payments, goals, investments and anything else you have.",
          )}
        </p>
        <SegmentedControl<Choice>
          ariaLabel={t("Periodo", "Period")}
          fullWidth
          value={choice}
          onChange={(value) => change(() => setChoice(value))}
          options={[
            { value: "all", label: t("Todo", "All") },
            { value: "year", label: t("Un año", "One year") },
            { value: "range", label: t("Entre fechas", "Date range") },
          ]}
        />
        {choice === "year" && (
          <Field label={t("Año", "Year")}>
            <Select value={year} onChange={(e) => change(() => setYear(e.target.value))}>
              {Array.from({ length: YEARS }, (_, i) => String(thisYear - i)).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {choice === "range" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Desde", "From")} error={problemOf("from")}>
              <Input type="date" value={from} onChange={(e) => change(() => setFrom(e.target.value))} />
            </Field>
            <Field label={t("Hasta", "To")} error={problemOf("to")}>
              <Input type="date" value={to} onChange={(e) => change(() => setTo(e.target.value))} />
            </Field>
          </div>
        )}
        {choice !== "all" && (
          <p className="text-sm leading-relaxed text-fg-muted">
            {t("Lo que no va por fechas, como tus cuentas, objetivos o carteras, sale siempre entero.", "Anything without dates, like your accounts, goals or wallets, is always included in full.")}
          </p>
        )}
        <FormAlert>{error}</FormAlert>
      </form>
    </Sheet>
  );
}
