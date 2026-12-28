"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardTitle, Field, IconButton, Input, Money, SegmentedControl, Select } from "@/components/ui";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { createRuleEngine } from "@/features/rules/apply";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { isISODate } from "@/lib/dates";
import type { ImportBatch } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { importTransactionsAction } from "../../actions";
import { directionSource, isComplete, isDirectionUnclear, type ImportFormat } from "../detect";
import { MAX_FILE_ROWS, MAX_IMPORT_ROWS } from "../limits";
import { categorySuggester, findRepeated, labelRows, withSuggestions } from "../match";
import type { ReadFile } from "../read-file";
import { balanceEffect, buildRows, coverageOf, fileAccounts as accountsInFile, totalsByCurrency, type Coverage } from "../rows";
import type { ImportPageData } from "../service";
import { ColumnMapper, MissingColumns, PositiveMeaning } from "./column-mapper";
import { ImportList, type ReviewRow } from "./import-list";

const sameName = (a: string, b: string) => foldText(a).trim() === foldText(b).trim();

/** Etiquetas que se nombran en el aviso de las que faltan. */
const MAX_TAG_NAMES = 5;

export interface ImportDraftProps {
  data: ImportPageData;
  today: string;
  fileName: string;
  file: ReadFile;
  /** Tabla elegida a mano; null para la propuesta, que es la primera. Al cambiarla se empieza de cero. */
  chosenTable: number | null;
  onTable: (index: number) => void;
  onCancel: () => void;
  onDone: (batch: ImportBatch) => void;
}

/** Revisión de un archivo ya leído: columnas, cuenta de destino y movimientos. No guarda nada hasta confirmar. */
export function ImportDraft({ data, today, fileName, file, chosenTable, onTable, onCancel, onDone }: ImportDraftProps) {
  const { t, locale } = useI18n();
  const { accounts, categories, existing, history, rules, tags, room, baseCurrency } = data;
  const read = file.tables[chosenTable ?? 0];
  const { table, separator, bank } = read;
  const [batchId] = useState(() => crypto.randomUUID());
  /** La última importación al abrir el archivo: con ella se calculó lo repetido y el saldo. */
  const [previousId] = useState(data.previousId);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (chosenTable === null) headingRef.current?.focus();
  }, [chosenTable]);

  const [format, setFormat] = useState<ImportFormat>(read.format);
  /** Lo marcado o desmarcado a mano; el resto sigue la propuesta. */
  const [marked, setMarked] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [chosenCategories, setChosenCategories] = useState<Readonly<Record<string, string>>>({});

  /** Cuentas que nombra el archivo (una exportación de Velora puede traer varias). */
  const fileAccounts = useMemo(() => accountsInFile(table, format.columns), [table, format.columns]);
  const signed = useMemo(() => directionSource(table, format) === "sign", [table, format]);
  const unclear = useMemo(() => isDirectionUnclear(table, format), [table, format]);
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
  /** Qué parte del archivo ya está en el saldo de la cuenta; null sigue la propuesta. */
  const [coverageChoice, setCoverageChoice] = useState<Coverage | null>(null);
  const [untilChoice, setUntilChoice] = useState<string | null>(null);

  const complete = isComplete(format.columns);
  const currency = account?.currency ?? baseCurrency;
  const { rows: allRows, issues, missingTags } = useMemo(
    () => (complete ? buildRows(table, format, { currency, categories, tags }) : { rows: [], issues: [], missingTags: [] }),
    [complete, table, format, currency, categories, tags],
  );
  const { rows, otherCurrency } = useMemo(() => {
    const ofAccount = fileAccount === null ? allRows : allRows.filter((r) => r.account === fileAccount);
    const usable = account ? ofAccount.filter((r) => r.currency === account.currency) : ofAccount;
    return { rows: usable, otherCurrency: ofAccount.length - usable.length };
  }, [allRows, fileAccount, account]);

  const limit = Math.min(MAX_IMPORT_ROWS, room);
  /** Las reglas miran el movimiento tal como viene en el archivo, ya en la cuenta elegida. */
  const labels = useMemo(() => labelRows(rows, createRuleEngine(rules), accountId), [rows, rules, accountId]);
  const repeated = useMemo(() => findRepeated(rows, existing, accountId, labels), [rows, existing, accountId, labels]);
  /** Se propone todo lo que no parece repetido, hasta donde cabe. */
  const proposed = useMemo(() => new Set(rows.filter((r) => !repeated.has(r.index)).slice(0, limit).map((r) => r.index)), [rows, repeated, limit]);

  /** Buscar el comercio en el historial es lo más lento: no se repite al marcar filas. */
  const suggestedRows = useMemo(() => {
    const suggest = categorySuggester(history.filter((h) => categories.some((c) => c.id === h.categoryId && c.kind === h.kind)));
    return withSuggestions(rows, suggest, labels);
  }, [rows, history, categories, labels]);

  const review = useMemo(
    () =>
      suggestedRows.map(({ suggestion, suggestedBy, ...row }): ReviewRow => {
        const chosen = chosenCategories[row.group] ?? row.categoryId;
        return {
          ...row,
          categoryId: chosen ?? suggestion ?? FALLBACK_CATEGORY[row.kind],
          suggestedBy: chosen ? null : suggestedBy,
          repeatedOn: repeated.get(row.index) ?? null,
          selected: marked.get(row.index) ?? proposed.has(row.index),
        };
      }),
    [suggestedRows, chosenCategories, repeated, marked, proposed],
  );

  const tagNames = missingTags.slice(0, MAX_TAG_NAMES).join(", ") + (missingTags.length > MAX_TAG_NAMES ? "…" : "");
  const selected = review.filter((r) => r.selected);
  const totals = totalsByCurrency(selected);
  // El saldo que se pone al crear la cuenta ya incluye lo anterior a ese día.
  const coverage = coverageChoice ?? (account ? coverageOf(selected, account.createdOn) : "none");
  const until = untilChoice ?? account?.createdOn ?? today;
  const missingDay = account !== null && coverage === "until" && !isISODate(until);
  const includedUntil = account === null || coverage === "none" || missingDay ? null : coverage === "all" ? today : until;
  const { changeCents } = balanceEffect(selected, includedUntil, today);
  const tooMany = selected.length > limit;
  const leftOut = rows.length - repeated.size - limit;

  const changeFormat = (next: ImportFormat) => {
    setFormat(next);
    setMarked(new Map());
  };
  const changeAccount = (id: string | null) => {
    setAccountId(id);
    setCoverageChoice(null);
    setUntilChoice(null);
  };
  const changeFileAccount = (name: string | null) => {
    setWantedFileAccount(name);
    changeAccount(name === null ? null : destinationFor(name));
  };
  const mark = (indexes: readonly number[], value: boolean) => setMarked((prev) => new Map([...prev, ...indexes.map((i) => [i, value] as const)]));

  const save = () =>
    startTransition(async () => {
      setFailure(null);
      const result = await importTransactionsAction({
        id: batchId,
        accountId,
        includedUntil,
        previousId,
        rows: selected.map(({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, tagIds }) => ({
          kind,
          amountCents,
          currency,
          date,
          time,
          categoryId,
          merchant,
          note,
          paymentMethod,
          taxCents,
          ...(tagIds.length > 0 ? { tagIds } : {}),
        })),
      }).catch(() => null);
      if (result?.ok) onDone(result.data);
      else setFailure(result?.error ?? t("No hemos podido confirmarlo. Comprueba tu conexión y vuelve a pulsar Importar: no se duplicará nada.", "We couldn't confirm it. Check your connection and press Import again: nothing will be duplicated."));
    });

  const count = (n: number) => n.toLocaleString(locale);
  const coverageQuestion = t("¿Ya están en el saldo de la cuenta?", "Are they already in the account's balance?");

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 ref={headingRef} tabIndex={-1} className="min-w-0 truncate text-sm font-medium text-fg-muted outline-hidden">
            {fileName}
          </h2>
          {bank && <Badge className="shrink-0">{bank}</Badge>}
        </div>
        <IconButton aria-label={t("Quitar este archivo", "Remove this file")} onClick={onCancel} disabled={pending}>
          <X aria-hidden />
        </IconButton>
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          {file.tables.length > 1 && (
            <Card as="section">
              <Field label={file.source === "sheet" ? t("Hoja del archivo", "Sheet in the file") : t("Tabla del archivo", "Table in the file")}>
                {/* Al cambiar de hoja se vuelve a montar todo: el foco se queda aquí. */}
                <Select autoFocus={chosenTable !== null} value={chosenTable ?? 0} disabled={pending} onChange={(e) => onTable(Number(e.target.value))}>
                  {file.tables.map((option, i) => (
                    <option key={i} value={i}>
                      {option.name ?? t(`Tabla ${i + 1}`, `Table ${i + 1}`)} ({count(option.table.rows.length)} {option.table.rows.length === 1 ? t("fila", "row") : t("filas", "rows")})
                    </option>
                  ))}
                </Select>
              </Field>
            </Card>
          )}
          {file.source === "pdf" && (
            <p role="note" className="rounded-card bg-warning/14 px-4 py-3 text-sm text-warning-fg">
              {t(
                "Un PDF no guarda filas ni columnas: las hemos deducido por el sitio de cada texto. Compara los importes con el documento antes de importar.",
                "A PDF doesn't store rows or columns: we worked them out from where each text sits. Check the amounts against the document before importing.",
              )}
            </p>
          )}
          <ColumnMapper table={table} separator={separator} format={format} signed={signed} onChange={changeFormat} />
          {!complete && <MissingColumns />}
          {complete && unclear && (
            <PositiveMeaning positiveIsExpense={format.positiveIsExpense} onChange={(positiveIsExpense) => changeFormat({ ...format, positiveIsExpense })} />
          )}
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
                    onChange={(next) => changeAccount(next?.id ?? null)}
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
                  <p className="text-sm font-medium">{coverageQuestion}</p>
                  <SegmentedControl
                    ariaLabel={coverageQuestion}
                    fullWidth
                    value={coverage}
                    onChange={setCoverageChoice}
                    options={[
                      { value: "none", label: t("No", "No") },
                      { value: "until", label: t("Hasta un día", "Up to a day") },
                      { value: "all", label: t("Todos", "All") },
                    ]}
                  />
                  {coverage === "until" && (
                    <Field label={t("Ya incluidos hasta", "Already included up to")} error={missingDay ? t("Elige un día.", "Choose a day.") : undefined}>
                      <Input type="date" value={until} max={today} onChange={(e) => setUntilChoice(e.target.value)} />
                    </Field>
                  )}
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
                        <Money cents={account.balanceCents + changeCents} currency={account.currency} />
                      </dd>
                    </div>
                  </dl>
                  <p className="text-sm text-fg-subtle">
                    {coverage === "none" && t("El saldo cambia con todos los que importes.", "The balance changes with everything you import.")}
                    {coverage === "all" && t("Se guardan y el saldo de hoy no cambia.", "They're saved and today's balance doesn't change.")}
                    {coverage === "until" &&
                      (until === account.createdOn
                        ? t("Ese día creaste la cuenta: el saldo solo cambia con los movimientos posteriores.", "You created the account that day: the balance only changes with later transactions.")
                        : t("El saldo solo cambia con los movimientos posteriores a ese día.", "The balance only changes with transactions after that day."))}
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
                      <dd className="text-lg font-semibold text-income">
                        <Money cents={total.incomeCents} currency={total.currency} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-fg-muted">{t("Gastos", "Expenses")}</dt>
                      <dd className="text-lg font-semibold text-expense">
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
            {table.truncated && (
              <p role="status" className="rounded-card bg-warning/14 px-4 py-3 text-sm text-warning-fg">
                {t(
                  `El archivo es muy largo y solo leemos las primeras ${count(MAX_FILE_ROWS)} filas. Para el resto, descarga un periodo más corto.`,
                  `The file is very long and we only read the first ${count(MAX_FILE_ROWS)} rows. For the rest, download a shorter period.`,
                )}
              </p>
            )}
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
            {missingTags.length > 0 && (
              <p role="status" className="rounded-card bg-surface-sunken px-4 py-3 text-sm text-fg-muted [overflow-wrap:anywhere]">
                {t(
                  `El archivo lleva etiquetas que no tienes: ${tagNames}. Se importa sin ellas. Si las quieres, créalas antes en Reglas y etiquetas.`,
                  `The file has tags you don't have: ${tagNames}. It'll be imported without them. If you want them, create them first in Rules and tags.`,
                )}
              </p>
            )}
            <ImportList
              rows={review}
              issues={issues}
              source={file.source}
              categories={categories}
              tags={tags}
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
              {failure && (
                <p role="alert" className="px-3 pt-1 text-sm text-danger-fg">
                  {failure}
                </p>
              )}
              <Button size="lg" fullWidth loading={pending} disabled={selected.length === 0 || tooMany || missingDay} onClick={save}>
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
