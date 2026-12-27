"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { CircleCheck, FileUp, LockKeyhole, Undo2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardDescription, CardTitle, Checkbox, ConfirmDialog, IconTile, PageHeader, buttonClasses, toast } from "@/components/ui";
import { FileError, type FileProblem } from "@/features/transactions/import/file-kind";
import { cn } from "@/lib/cn";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { importFileAction, previewImportAction, undoImportAction } from "../actions";
import { joinFiles, readBrokerFile } from "../file/read-file";
import type { BrokerFile, FileBroker } from "../file/table";
import { BROKER_NAMES, rowLabel, rowsLabel } from "../labels";
import { MAX_FILE_ENTRIES, type ImportPreview, type ImportSummary } from "../types";
import { AssetTitle, DuplicateRows, ReviewGroup } from "./review-list";

const ACCEPT = [
  ".csv,.txt,.xml,.xlsx,.xls",
  "text/csv,text/plain,text/comma-separated-values,text/xml,application/xml",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel",
].join(",");
const MAX_FILES = 12;

type Stage = { step: "pick"; problem: string | null } | { step: "review"; file: BrokerFile; preview: ImportPreview } | { step: "done"; summary: ImportSummary };

/** Lo que se manda al servidor: lo entendido del archivo, no el archivo. */
const payload = ({ source, reading: { instruments, entries } }: BrokerFile) => ({ source, instruments, entries });
const brokerName = (broker: string): string => BROKER_NAMES[broker as FileBroker] ?? broker;
const offline = (t: Translate) => t("No hemos podido hacerlo. Comprueba tu conexión y vuelve a intentarlo.", "We couldn’t do it. Check your connection and try again.");

function fileProblem(problem: FileProblem, t: Translate): string {
  switch (problem) {
    case "empty":
      return t("El archivo está vacío.", "The file is empty.");
    case "too-big":
    case "too-heavy":
    case "too-slow":
      return t("El archivo es demasiado grande. Descarga un periodo más corto.", "The file is too large. Download a shorter period.");
    case "protected":
      return t("El archivo tiene contraseña. Ábrelo, guarda una copia sin ella y elige esa copia.", "The file is password-protected. Open it, save a copy without the password and choose that copy.");
    case "damaged":
      return t("No podemos abrir el archivo: parece incompleto o dañado. Vuelve a descargarlo.", "We can’t open the file: it looks incomplete or damaged. Download it again.");
    case "no-reader":
      return t("No hemos podido cargar el lector de Excel. Comprueba tu conexión y vuelve a elegir el archivo.", "We couldn’t load the Excel reader. Check your connection and choose the file again.");
    default:
      return t("No reconocemos este archivo. Comprueba que es uno de los de la lista y que está tal como lo descargaste.", "We don’t recognise this file. Check that it’s one of those listed and that it’s just as you downloaded it.");
  }
}

/** Lee los archivos y pregunta al servidor qué pasaría al importarlos. */
async function review(files: readonly File[], t: Translate): Promise<Stage> {
  const fail = (problem: string): Stage => ({ step: "pick", problem });
  if (files.length > MAX_FILES) return fail(t(`Elige como mucho ${MAX_FILES} archivos.`, `Choose ${MAX_FILES} files at most.`));
  const read: BrokerFile[] = [];
  try {
    for (const file of files) read.push(await readBrokerFile(file));
  } catch (error) {
    return fail(fileProblem(error instanceof FileError ? error.problem : "damaged", t));
  }
  const file = joinFiles(read);
  if (!file) return fail(t("Los archivos son de brókers o de tipos distintos. Impórtalos de uno en uno.", "The files are from different brokers or of different kinds. Import them one at a time."));
  const { entries, skipped } = file.reading;
  if (entries.length === 0) {
    return fail(
      skipped > 0
        ? t("El archivo solo lleva movimientos que Velora no apunta en Inversiones, como ingresos, traspasos o divisas.", "The file only has activity Velora doesn’t record under Investments, such as deposits, transfers or currency exchanges.")
        : t("El archivo no lleva ninguna operación.", "There are no transactions in the file."),
    );
  }
  if (entries.length > MAX_FILE_ENTRIES) return fail(t("El archivo lleva demasiadas operaciones. Descarga un periodo más corto.", "The file has too many transactions. Download a shorter period."));
  const result = await previewImportAction(payload(file)).catch(() => null);
  return result?.ok ? { step: "review", file, preview: result.data } : fail(result?.error ?? offline(t));
}

/** Importar operaciones desde el archivo que descarga un bróker: elegirlo, revisar y confirmar. */
export function BrokerImportView({ lastImport }: { lastImport: ImportSummary | null }) {
  const { t } = useI18n();
  const [stage, setStage] = useState<Stage>({ step: "pick", problem: null });
  const pick = () => setStage({ step: "pick", problem: null });
  return (
    <>
      <PageHeader
        title={t("Importar operaciones", "Import transactions")}
        subtitle={t("Desde el archivo que descargas de tu bróker", "From the file you download from your broker")}
        back={{ href: routes.investments, label: t("Inversiones", "Investments") }}
      />
      <div className="flex max-w-2xl flex-col gap-4">
        {stage.step === "pick" && (
          <>
            <FilePicker problem={stage.problem} onFiles={async (files) => setStage(await review(files, t))} />
            {lastImport && <LastImport summary={lastImport} />}
          </>
        )}
        {stage.step === "review" && (
          <Review file={stage.file} preview={stage.preview} previousId={lastImport?.id ?? null} onCancel={pick} onDone={(summary) => setStage({ step: "done", summary })} />
        )}
        {stage.step === "done" && <Done summary={stage.summary} onAgain={pick} />}
      </div>
    </>
  );
}

function FilePicker({ problem, onFiles }: { problem: string | null; onFiles: (files: File[]) => Promise<void> }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, startReading] = useTransition();
  const take = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length > 0) startReading(() => onFiles(files));
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    take(e.target.files);
    // Permite volver a elegir el mismo archivo.
    e.target.value = "";
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    take(e.dataTransfer.files);
  };

  const formats: [FileBroker, string][] = [
    ["ibkr", t("el extracto de actividad (Activity Statement) en CSV, o una Flex Query en XML o CSV", "the Activity Statement as CSV, or a Flex Query as XML or CSV")],
    ["trading212", t("el historial en CSV", "the history as CSV")],
    ["degiro", t("Transacciones y Estado de cuenta, en CSV o Excel. Elige los dos a la vez", "Transactions and Account Statement, as CSV or Excel. Choose both at once")],
    ["traderepublic", t("la exportación de transacciones en CSV", "the transaction export as CSV")],
    ["bitvavo", t("el historial de transacciones en CSV", "the transaction history as CSV")],
  ];

  return (
    <Card
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      padding="lg"
      className={cn("flex flex-col items-center gap-5 border-dashed transition-colors duration-200", dragging ? "border-brand-500 bg-brand-500/8" : "border-line-strong")}
    >
      <IconTile icon={<FileUp />} size="lg" />
      <div className="text-center">
        <CardTitle as="h2">{t("Elige el archivo de tu bróker", "Choose your broker’s file")}</CardTitle>
        <CardDescription className="mx-auto max-w-md">
          {t("Antes de guardar nada verás qué se va a apuntar. Puedes elegir varios del mismo bróker, por ejemplo uno por año.", "You’ll see what’s going to be added before anything is saved. You can choose several from the same broker, such as one per year.")}
        </CardDescription>
      </div>
      <Button size="lg" loading={reading} leftIcon={<FileUp aria-hidden />} onClick={() => inputRef.current?.click()}>
        {t("Elegir archivo", "Choose file")}
      </Button>
      {problem && !reading && (
        <p role="alert" className="w-full rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {problem}
        </p>
      )}
      <dl className="flex w-full flex-col gap-2 rounded-2xl bg-surface-sunken p-4 text-sm leading-snug">
        {formats.map(([broker, what]) => (
          <div key={broker}>
            <dt className="inline font-medium text-fg">{BROKER_NAMES[broker]}: </dt>
            <dd className="inline text-fg-muted">{what}.</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-start gap-2.5 text-[13px] leading-snug text-fg-muted">
        <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
        {t("El archivo se lee en tu dispositivo y no se sube: a nuestro servidor solo llegan las operaciones y los cobros.", "The file is read on your device and isn’t uploaded: only the transactions and payments reach our server.")}
      </p>
      <input ref={inputRef} type="file" multiple accept={ACCEPT} aria-label={t("Archivo del bróker", "Broker file")} className="sr-only" tabIndex={-1} onChange={onChange} />
    </Card>
  );
}

const ASSETS_SHOWN = 8;

function Review({ file, preview, previousId, onCancel, onDone }: { file: BrokerFile; preview: ImportPreview; previousId: string | null; onCancel: () => void; onDone: (summary: ImportSummary) => void }) {
  const { t, locale } = useI18n();
  // El mismo id en cada intento: si la respuesta se pierde, repetirlo no lo apunta dos veces.
  const [id] = useState(() => crypto.randomUUID());
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const duplicates = preview.reviews.filter((r) => r.type === "duplicate");
  const uncovered = preview.reviews.filter((r) => r.type === "uncovered");
  const extra = duplicates.filter((r) => added.has(r.id));
  const extraPayments = extra.filter((r) => r.kind === "income").length;
  const operations = preview.operations + extra.length - extraPayments;
  const payments = preview.payments + extraPayments;
  const name = brokerName(file.broker);
  const skipped = preview.skipped + file.reading.skipped;
  const count = (n: number) => n.toLocaleString(locale);
  const notes: ReactNode[] = [
    preview.already > 0 && t(`Ya estaban en Velora y no se repiten: ${count(preview.already)}.`, `Already in Velora, so not repeated: ${count(preview.already)}.`),
    skipped > 0 &&
      t(
        `De un tipo que Velora no apunta, como ingresos, traspasos, opciones o divisas: ${count(skipped)}.`,
        `Of a kind Velora doesn’t record, such as deposits, transfers, options or currency exchanges: ${count(skipped)}.`,
      ),
    file.part === "trades" && t("Este archivo solo trae compras y ventas. Los dividendos vienen en el Estado de cuenta.", "This file only has purchases and sales. Dividends are in the Account Statement."),
    file.part === "income" && t("Este archivo solo trae dividendos. Las compras y ventas vienen en Transacciones.", "This file only has dividends. Purchases and sales are in Transactions."),
  ].filter(Boolean);

  const toggle = (review: string, checked: boolean) => {
    const next = new Set(added);
    if (checked) next.add(review);
    else next.delete(review);
    setAdded(next);
  };
  const confirm = () =>
    startTransition(async () => {
      setProblem(null);
      const result = await importFileAction({ id, previousId, file: payload(file), add: [...added] }).catch(() => null);
      if (result?.ok) onDone(result.data);
      else setProblem(result?.error ?? offline(t));
    });

  return (
    <>
      <Card as="section" aria-labelledby="import-review" className="flex flex-col gap-5">
        <div>
          <p className="text-sm font-medium text-fg-muted">{name}</p>
          <CardTitle as="h2" id="import-review" className="mt-0.5 text-xl">
            {operations + payments > 0 ? rowsLabel(operations, payments, t, locale) : t("Nada nuevo que apuntar", "Nothing new to add")}
          </CardTitle>
          {preview.from && preview.to && (
            <CardDescription>{preview.from === preview.to ? formatDate(preview.from, "medium", locale) : `${formatDate(preview.from, "medium", locale)} – ${formatDate(preview.to, "medium", locale)}`}</CardDescription>
          )}
        </div>
        {preview.assets.length > 0 && (
          <ul className="divide-y divide-line rounded-2xl border border-line px-4">
            {preview.assets.slice(0, showAll ? undefined : ASSETS_SHOWN).map((asset) => (
              <li key={asset.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <AssetTitle {...asset} />
                  <p className="mt-0.5 text-sm text-fg-muted">{rowsLabel(asset.operations, asset.payments, t, locale)}</p>
                </div>
                {asset.isNew && (
                  <Badge tone="brand" size="sm">
                    {t("Nueva", "New")}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
        {preview.assets.length > ASSETS_SHOWN && !showAll && (
          <Button variant="ghost" size="sm" onClick={() => setShowAll(true)} className="self-start">
            {t(`Ver las ${count(preview.assets.length)} inversiones`, `Show all ${count(preview.assets.length)} investments`)}
          </Button>
        )}
        {notes.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm text-fg-muted">
            {notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        )}
      </Card>

      {preview.reviews.length > 0 && (
        <Card className="flex flex-col gap-7">
          <ReviewGroup
            title={t("Puede que ya las tuvieras", "You may already have these")}
            description={t("Se parecen a algo que ya está en Velora. No se apuntarán salvo que las marques.", "They look like something that’s already in Velora. They won’t be added unless you tick them.")}
            items={duplicates}
          >
            {(review) => (
              <>
                <AssetTitle {...review} />
                <DuplicateRows review={review} source={name} />
                <Checkbox checked={added.has(review.id)} onCheckedChange={(checked) => toggle(review.id, checked)} label={t("Es otra: apuntarla también", "It’s another: add it too")} />
              </>
            )}
          </ReviewGroup>
          <ReviewGroup
            title={t("Ventas sin su compra", "Sales with no purchase")}
            description={t(
              "No se apuntarán: la compra no está en el archivo ni en Velora. Si tienes un archivo anterior, elígelos los dos a la vez.",
              "These won’t be added: the purchase isn’t in the file or in Velora. If you have an earlier file, choose both at once.",
            )}
            items={uncovered}
          >
            {(review) => (
              <>
                <AssetTitle {...review} />
                <p className="mt-0.5 text-sm text-fg-muted">{rowLabel(review.fresh, t, locale)}</p>
              </>
            )}
          </ReviewGroup>
        </Card>
      )}

      {problem && (
        <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {problem}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-end">
        {operations + payments > 0 && (
          <Button onClick={confirm} loading={pending}>
            {t(`Importar ${count(operations + payments)}`, `Import ${count(operations + payments)}`)}
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          {t("Elegir otro archivo", "Choose another file")}
        </Button>
      </div>
    </>
  );
}

/** Botón que deshace una importación completa, con confirmación. */
function UndoButton({ summary, onUndone }: { summary: ImportSummary; onUndone?: () => void }) {
  const { t, locale } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const undo = () =>
    startTransition(async () => {
      const result = await undoImportAction(summary.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? offline(t));
        return;
      }
      setConfirming(false);
      toast.success(t("Importación deshecha", "Import undone"));
      onUndone?.();
    });
  const rows = rowsLabel(summary.operations, summary.payments, t, locale);
  return (
    <>
      <Button variant="secondary" leftIcon={<Undo2 aria-hidden />} onClick={() => setConfirming(true)}>
        {t("Deshacer importación", "Undo import")}
      </Button>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={undo}
        loading={pending}
        title={t("¿Deshacer la importación?", "Undo the import?")}
        description={t(
          `Se quitará lo que trajo (${rows}), aunque lo hayas editado después. Lo demás se queda igual.`,
          `What it brought in will be removed (${rows}), even if you’ve edited it since. Everything else stays the same.`,
        )}
        confirmLabel={t("Deshacer", "Undo")}
      />
    </>
  );
}

function LastImport({ summary }: { summary: ImportSummary }) {
  const { t, locale } = useI18n();
  return (
    <Card as="section" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <CardTitle as="h2">{t("Última importación", "Latest import")}</CardTitle>
        <CardDescription>
          {brokerName(summary.broker)} · {rowsLabel(summary.operations, summary.payments, t, locale)} · {formatDate(dateInTimeZone(new Date(summary.createdAt)), "medium", locale)}
        </CardDescription>
      </div>
      <UndoButton summary={summary} />
    </Card>
  );
}

function Done({ summary, onAgain }: { summary: ImportSummary; onAgain: () => void }) {
  const { t, locale } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Card padding="lg">
      <div ref={ref} tabIndex={-1} className="flex flex-col items-center gap-4 text-center outline-hidden">
        <IconTile icon={<CircleCheck />} color="var(--success)" size="lg" />
        <div>
          <CardTitle as="h2">{t(`Importado: ${rowsLabel(summary.operations, summary.payments, t, locale)}`, `Imported: ${rowsLabel(summary.operations, summary.payments, t, locale)}`)}</CardTitle>
          <CardDescription>
            {t("Si algo no cuadra, puedes deshacer la importación entera mientras no importes otro archivo.", "If something looks off, you can undo the whole import until you import another file.")}
          </CardDescription>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          <Link href={routes.investments} className={buttonClasses()}>
            {t("Ver inversiones", "View investments")}
          </Link>
          <Button variant="secondary" onClick={onAgain}>
            {t("Importar otro archivo", "Import another file")}
          </Button>
          <UndoButton summary={summary} onUndone={onAgain} />
        </div>
      </div>
    </Card>
  );
}
