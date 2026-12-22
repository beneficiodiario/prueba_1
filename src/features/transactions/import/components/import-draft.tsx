"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardTitle, Field, IconButton, Money, SegmentedControl, Select, toast } from "@/components/ui";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { ImportBatch } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { importTransactionsAction } from "../../actions";
import { isComplete, type ImportFormat, type ReadCsv } from "../detect";
import { MAX_IMPORT_ROWS } from "../limits";
import { categorySuggester, findRepeated, merchantKey } from "../match";
import { buildRows, netUntil, totalsByCurrency, type ImportRow } from "../rows";
import type { ImportPageData } from "../service";
import { ColumnMapper, MissingColumns } from "./column-mapper";
import { ImportList, type ReviewRow } from "./import-list";

/** Mismo comercio y mismo tipo comparten categoría; sin comercio, cada fila va por su cuenta. */
const groupOf = (row: ImportRow, key: string) => (key ? `${row.kind}:${key}` : `#${row.index}`);

const sameName = (a: string, b: string) => foldText(a).trim() === foldText(b).trim();

export interface ImportDraftProps {
  data: ImportPageData;
  today: string;
  fileName: string;
  read: ReadCsv;
  onCancel: () => void;
  onDone: (batch: ImportBatch) => void;
}

/** Revisión de un CSV ya leído: columnas, cuenta de destino y movimientos. No guarda nada hasta confirmar. */
export function ImportDraft({ data, today, fileName, read, onCancel, onDone }: ImportDraftProps) {
  const { t, locale } = useI18n();
  const { accounts, categories, existing, history, room, baseCurrency } = data;
  const { table, separator } = read;
  const [batchId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const [format, setFormat] = useState<ImportFormat>(read.format);
  /** Lo marcado o desmarcado a mano; el resto sigue la propuesta. */
  const [marked, setMarked] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [chosenCategories, setChosenCategories] = useState<Readonly<Record<string, string>>>({});

  const accountColumn = format.columns.account;
  /** Cuentas que nombra el archivo (una exportación de Velora puede traer varias). */
  const fileAccounts = useMemo(
    () => (accountColumn === undefined ? [] : [...new Set(table.rows.map((r) => (r.cells[accountColumn] ?? "").trim()))]),
    [table, accountColumn],
  );
  /** La cuenta con el nombre que da el archivo; si no hay ninguna (un IBAN, por ejemplo), la principal. */
  const destinationFor = (name: string | undefined) => {
    if (name === "") return null;
    const named = name === undefined ? undefined : accounts.find((a) => sameName(a.name, name));
    return (named ?? accounts.find((a) => a.isDefault))?.id ?? null;
  };

  const [wantedFileAccount, setWantedFileAccount] = useState<string | null>(accounts.length > 0 ? (fileAccounts[0] ?? null) : null);
  const fileAccount = fileAccounts.length > 1 && wantedFileAccount !== null && fileAccounts.includes(wantedFileAccount) ? wantedFileAccount : null;
  const [accountId, setAccountId] = useState(() => destinationFor(fileAccounts[0]));
  const account = accounts.find((a) => a.id === accountId) ?? null;
  const [keepChoice, setKeepChoice] = useState<boolean | null>(null);

  const complete = isComplete(format.columns);
  const currency = account?.currency ?? baseCurrency;
  const { rows: allRows, issues } = useMemo(
    () => (complete ? buildRows(table, format, { currency, categories }) : { rows: [], issues: [] }),
    [complete, table, format, currency, categories],
  );
  const { rows, otherCurrency } = useMemo(() => {
    const ofAccount = fileAccount === null ? allRows : allRows.filter((r) => r.account === fileAccount);
    const usable = account ? ofAccount.filter((r) => r.currency === account.currency) : ofAccount;
    return { rows: usable, otherCurrency: ofAccount.length - usable.length };
  }, [allRows, fileAccount, account]);

  const limit = Math.min(MAX_IMPORT_ROWS, room);
  const repeated = useMemo(() => findRepeated(rows, existing, accountId), [rows, existing, accountId]);
  /** Se propone todo lo que no parece repetido, hasta donde cabe. */
  const proposed = useMemo(() => new Set(rows.filter((r) => !repeated.has(r.index)).slice(0, limit).map((r) => r.index)), [rows, repeated, limit]);

  const review = useMemo((): ReviewRow[] => {
    const suggest = categorySuggester(history.filter((h) => categories.some((c) => c.id === h.categoryId && c.kind === h.kind)));
    return rows.map((row) => {
      const key = merchantKey(row.merchant);
      const group = groupOf(row, key);
      const chosen = chosenCategories[group] ?? row.categoryId;
      const suggested = chosen ? null : suggest(key, row.kind);
      return {
        ...row,
        group,
        categoryId: chosen ?? suggested ?? FALLBACK_CATEGORY[row.kind],
        suggested: suggested !== null,
        repeatedOn: repeated.get(row.index) ?? null,
        selected: marked.get(row.index) ?? proposed.has(row.index),
      };
    });
  }, [rows, history, categories, chosenCategories, repeated, marked, proposed]);

  const selected = review.filter((r) => r.selected);
  const totals = totalsByCurrency(selected);
  const netCents = netUntil(selected, today);
  const latest = selected.reduce((max, r) => (r.date > max ? r.date : max), "");
  // El saldo que se pone al crear la cuenta ya incluye lo anterior a ese día.
  const keepBalance = account !== null && (keepChoice ?? (latest !== "" && latest <= account.createdOn));
  const tooMany = selected.length > limit;
  const leftOut = rows.length - repeated.size - limit;

  const changeFormat = (next: ImportFormat) => {
    setFormat(next);
    setMarked(new Map());
  };
  const changeFileAccount = (name: string | null) => {
    setWantedFileAccount(name);
    setAccountId(name === null ? null : destinationFor(name));
    setKeepChoice(null);
  };
  const mark = (indexes: readonly number[], value: boolean) => setMarked((prev) => new Map([...prev, ...indexes.map((i) => [i, value] as const)]));

  const save = () =>
    startTransition(async () => {
      const result = await importTransactionsAction({
        id: batchId,
        accountId,
        keepBalance,
        rows: selected.map(({ kind, amountCents, currency, date, categoryId, merchant, note, paymentMethod, taxCents }) => ({
          kind,
          amountCents,
          currency,
          date,
          categoryId,
          merchant,
          note,
          paymentMethod,
          taxCents,
        })),
      }).catch(() => null);
      if (result?.ok) onDone(result.data);
      else toast.error(result?.error ?? t("No hemos podido confirmarlo. Comprueba tu conexión y vuelve a pulsar Importar: no se duplicará nada.", "We couldn't confirm it. Check your connection and press Import again: nothing will be duplicated."));
    });

  const count = (n: number) => n.toLocaleString(locale);

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 ref={headingRef} tabIndex={-1} className="min-w-0 truncate text-sm font-medium text-fg-muted outline-hidden">
          {fileName}
        </h2>
        <IconButton aria-label={t("Quitar este archivo", "Remove this file")} onClick={onCancel} disabled={pending}>
          <X aria-hidden />
        </IconButton>
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          <ColumnMapper table={table} separator={separator} format={format} onChange={changeFormat} />
          {!complete && <MissingColumns />}
        </div>

        {complete && (
          <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <Card as="section" className="flex flex-col gap-4">
              <CardTitle>{t("Dónde se guardan", "Where they go")}</CardTitle>
              {fileAccounts.length > 1 && (
                <Field label={t("Cuenta del archivo", "Account in the file")} hint={t("Importa una cada vez para que cada saldo cuadre.", "Import one at a time so each balance adds up.")}>
                  <Select value={fileAccount === null ? "" : `=${fileAccount}`} onChange={(e) => changeFileAccount(e.target.value === "" ? null : e.target.value.slice(1))}>
                    {fileAccounts.map((name) => (
                      <option key={name} value={`=${name}`}>
                        {name || t("Sin cuenta", "No account")}
                      </option>
                    ))}
                    <option value="">{t("Todas", "All")}</option>
                  </Select>
                </Field>
              )}
              {accounts.length > 0 ? (
                <Field label={t("Cuenta de destino", "Destination account")}>
                  <AccountSelect
                    accounts={accounts}
                    value={accountId}
                    onChange={(next) => {
                      setAccountId(next?.id ?? null);
                      setKeepChoice(null);
                    }}
                  />
                </Field>
              ) : (
                <p className="text-sm text-fg-muted">
                  {t("No tienes cuentas en Velora: se guardan sin cuenta y no cambian ningún saldo.", "You have no accounts in Velora: they're saved without one and no balance changes.")}
                </p>
              )}
              {otherCurrency > 0 && account && (
                <p role="status" className="rounded-2xl bg-warning/14 px-4 py-3 text-sm text-warning-fg">
                  {t(
                    `${count(otherCurrency)} en otra moneda se quedan fuera: esta cuenta solo admite ${account.currency}.`,
                    `${count(otherCurrency)} in another currency are left out: this account only takes ${account.currency}.`,
                  )}
                </p>
              )}
              {account && (
                <div className="flex flex-col gap-3 border-t border-line pt-4">
                  <SegmentedControl
                    ariaLabel={t("Qué pasa con el saldo", "What happens to the balance")}
                    fullWidth
                    value={keepBalance ? "keep" : "change"}
                    onChange={(value) => setKeepChoice(value === "keep")}
                    options={[
                      { value: "change", label: t("Cambiar saldo", "Change balance") },
                      { value: "keep", label: t("Mantenerlo", "Keep it") },
                    ]}
                  />
                  <dl className="flex items-end justify-between gap-3" data-testid="import-balance">
                    <div>
                      <dt className="text-sm text-fg-muted">{t("Saldo hoy", "Balance today")}</dt>
                      <dd className="text-lg font-semibold">
                        <Money cents={account.balanceCents} currency={account.currency} />
                      </dd>
                    </div>
                    <div className="text-right">
                      <dt className="text-sm text-fg-muted">{t("Después de importar", "After importing")}</dt>
                      <dd className="text-lg font-semibold">
                        <Money cents={account.balanceCents + (keepBalance ? 0 : netCents)} currency={account.currency} />
                      </dd>
                    </div>
                  </dl>
                  <p className="text-sm text-fg-subtle">
                    {keepBalance
                      ? t("Para cuando el saldo de la cuenta ya incluye estos movimientos.", "For when the account's balance already includes these transactions.")
                      : t("Para cuando el saldo de la cuenta aún no los incluye.", "For when the account's balance doesn't include them yet.")}
                  </p>
                </div>
              )}
            </Card>

            <Card as="section" aria-label={t("Total que se importa", "Total to import")} data-testid="import-totals">
              <dl className="flex flex-col gap-3">
                {(totals.length > 0 ? totals : [{ currency, incomeCents: 0, expenseCents: 0 }]).map((total) => (
                  <div key={total.currency} className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-sm text-fg-muted">{t("Ingresos", "Income")}</dt>
                      <dd className="text-lg font-semibold text-success-fg">
                        <Money cents={total.incomeCents} currency={total.currency} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-fg-muted">{t("Gastos", "Expenses")}</dt>
                      <dd className="text-lg font-semibold">
                        <Money cents={total.expenseCents} currency={total.currency} />
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </Card>
          </aside>
        )}

        {complete && (
          <section aria-label={t("Movimientos del archivo", "Transactions in the file")} className="flex min-w-0 flex-col gap-4 lg:col-start-1">
            {leftOut > 0 && (
              <p role="status" className="rounded-card bg-warning/14 px-4 py-3 text-sm text-warning-fg">
                {room < MAX_IMPORT_ROWS
                  ? t(`Solo caben ${count(room)} movimientos más en tu cuenta de Velora: hemos marcado los primeros del archivo.`, `There's only room for ${count(room)} more transactions in your Velora account: we've ticked the first ones in the file.`)
                  : t(
                      `Se importan hasta ${count(MAX_IMPORT_ROWS)} de una vez y hemos marcado los primeros. Para los demás, vuelve a abrir este archivo al terminar: los ya importados saldrán como repetidos.`,
                      `You can import up to ${count(MAX_IMPORT_ROWS)} at a time and we've ticked the first ones. For the rest, open this file again when you're done: the ones already imported will show as repeated.`,
                    )}
              </p>
            )}
            <ImportList
              rows={review}
              issues={issues}
              categories={categories}
              disabled={pending}
              onMark={mark}
              onCategory={(group, categoryId) => setChosenCategories((prev) => ({ ...prev, [group]: categoryId }))}
            />
            {/* En móvil, fija por encima de la barra de pestañas (mismo hueco que al revisar un ticket). */}
            <div
              className={cn(
                "glass sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+52px)] z-10 -mx-2 flex flex-col gap-2 rounded-[26px] p-2 shadow-e3",
                "lg:bottom-4 lg:mx-0",
              )}
            >
              {tooMany && (
                <p role="alert" className="px-3 pt-1 text-sm text-danger-fg">
                  {t(`Has marcado ${count(selected.length)} y el máximo es ${count(limit)}.`, `You've ticked ${count(selected.length)} and the maximum is ${count(limit)}.`)}
                </p>
              )}
              <Button size="lg" fullWidth loading={pending} disabled={selected.length === 0 || tooMany} onClick={save}>
                {selected.length === 0
                  ? t("Nada que importar", "Nothing to import")
                  : `${t("Importar", "Import")} ${count(selected.length)} ${selected.length === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`}
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
