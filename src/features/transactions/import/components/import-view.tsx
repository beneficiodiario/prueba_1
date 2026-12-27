"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { CircleCheck, FileUp, LockKeyhole, Undo2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardDescription, CardTitle, ConfirmDialog, IconTile, PageHeader, buttonClasses, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import type { ImportBatch } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { undoLastImportAction } from "../../actions";
import { FileError, type FileProblem } from "../file-kind";
import { MAX_PDF_PAGES } from "../limits";
import { readFile, type ReadFile } from "../read-file";
import type { ImportPageData } from "../service";
import { ImportDraft } from "./import-draft";

/** Extensiones y tipos: en Android el selector de archivos solo entiende los tipos. */
const ACCEPT = [
  ".xlsx,.xls,.ods,.csv,.txt,.tsv,.pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.oasis.opendocument.spreadsheet",
  "text/csv,text/plain,text/tab-separated-values,text/comma-separated-values,application/pdf",
].join(",");

type Stage =
  | { step: "pick"; problem: FileProblem | null }
  | { step: "draft"; name: string; file: ReadFile; chosenTable: number | null }
  | { step: "done"; batch: ImportBatch };

/** Importar movimientos desde un archivo del banco: elegirlo, revisar y confirmar. */
export function ImportView({ today, ...data }: ImportPageData & { today: string }) {
  const { t } = useI18n();
  const [stage, setStage] = useState<Stage>({ step: "pick", problem: null });
  const pick = () => setStage({ step: "pick", problem: null });

  const open = async (file: File) => {
    const stage = await readFile(file).then(
      (read): Stage => ({ step: "draft", name: file.name, file: read, chosenTable: null }),
      (error: unknown): Stage => ({ step: "pick", problem: error instanceof FileError ? error.problem : "damaged" }),
    );
    setStage(stage);
  };

  return (
    <>
      <PageHeader
        title={t("Importar movimientos", "Import transactions")}
        subtitle={t("Trae de una vez los movimientos que descargas de tu banco", "Bring in the transactions you download from your bank all at once")}
        back={{ href: routes.transactions, label: t("Movimientos", "Transactions") }}
      />
      {stage.step === "pick" && (
        <div className="flex max-w-2xl flex-col gap-4">
          <FilePicker problem={stage.problem} onFile={open} />
          {data.lastImport && <LastImport batch={data.lastImport} />}
        </div>
      )}
      {stage.step === "draft" && (
        <ImportDraft
          key={stage.chosenTable}
          data={data}
          today={today}
          fileName={stage.name}
          file={stage.file}
          chosenTable={stage.chosenTable}
          onTable={(chosenTable) => setStage({ ...stage, chosenTable })}
          onCancel={pick}
          onDone={(batch) => setStage({ step: "done", batch })}
        />
      )}
      {stage.step === "done" && <ImportDone batch={stage.batch} onAgain={pick} />}
    </>
  );
}

function FilePicker({ problem, onFile }: { problem: FileProblem | null; onFile: (file: File) => Promise<void> }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, startReading] = useTransition();

  const take = (file: File | undefined) => {
    if (file) startReading(() => onFile(file));
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    take(e.target.files?.[0]);
    // Permite volver a elegir el mismo archivo.
    e.target.value = "";
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    take(e.dataTransfer.files[0]);
  };

  const problems: Record<FileProblem, string> = {
    empty: t("El archivo está vacío.", "The file is empty."),
    "too-big": t("El archivo pesa demasiado: hasta 5 MB, o 15 MB si es un PDF. Descarga un periodo más corto.", "The file is too large: up to 5 MB, or 15 MB for a PDF. Download a shorter period."),
    "too-heavy": t("El archivo lleva dentro muchos más datos de los que tiene un extracto y no lo abrimos. Descarga un periodo más corto.", "The file holds far more data than a statement does, so we don't open it. Download a shorter period."),
    "too-many-pages": t(`El PDF tiene más de ${MAX_PDF_PAGES} páginas. Descarga un periodo más corto.`, `The PDF has more than ${MAX_PDF_PAGES} pages. Download a shorter period.`),
    "too-slow": t("Está tardando demasiado en leerse y lo hemos parado. Prueba con un periodo más corto.", "It's taking too long to read, so we stopped. Try a shorter period."),
    protected: t("El archivo tiene contraseña. Ábrelo, guarda una copia sin ella y elige esa copia.", "The file is password-protected. Open it, save a copy without the password and choose that copy."),
    damaged: t("No podemos abrir el archivo: parece incompleto o dañado. Vuelve a descargarlo de tu banco.", "We can't open the file: it looks incomplete or damaged. Download it from your bank again."),
    scanned: t(
      "Este PDF es una imagen escaneada, sin texto que leer. Descarga los movimientos en Excel, CSV o PDF desde la web de tu banco.",
      "This PDF is a scanned image with no text to read. Download your transactions as Excel, CSV or PDF from your bank's website.",
    ),
    "no-year": t(
      "Las fechas de este PDF no llevan el año y no encontramos de qué periodo es. Descarga los movimientos en Excel o CSV.",
      "The dates in this PDF have no year and we can't find which period it covers. Download your transactions as Excel or CSV.",
    ),
    "no-movements": t(
      "No encontramos movimientos en este archivo. Comprueba que sea el listado de movimientos de tu banco, con su fecha y su importe.",
      "We couldn't find any transactions in this file. Check that it's your bank's list of transactions, with dates and amounts.",
    ),
    "no-reader": t("No hemos podido cargar el lector de Excel y PDF. Comprueba tu conexión y vuelve a elegir el archivo.", "We couldn't load the Excel and PDF reader. Check your connection and choose the file again."),
  };

  return (
    <Card
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      padding="lg"
      className={cn("flex flex-col items-center gap-4 border-dashed text-center transition-colors duration-200", dragging ? "border-brand-500 bg-brand-500/8" : "border-line-strong")}
    >
      <IconTile icon={<FileUp />} size="lg" />
      <div>
        <CardTitle as="h2">{t("Elige el extracto de tu banco", "Choose your bank statement")}</CardTitle>
        <CardDescription className="mx-auto max-w-md">
          {t(
            "Descárgalo desde la web de tu banco en Excel, CSV o PDF. Antes de guardar nada verás qué hemos entendido y podrás corregirlo. También vale el CSV que exporta Velora.",
            "Download it from your bank's website as Excel, CSV or PDF. Before anything is saved you'll see what we understood and can correct it. The CSV that Velora exports works too.",
          )}
        </CardDescription>
      </div>
      <Button size="lg" loading={reading} leftIcon={<FileUp aria-hidden />} onClick={() => inputRef.current?.click()}>
        {t("Elegir archivo", "Choose file")}
      </Button>
      <p className="hidden text-sm text-fg-subtle lg:block">{t("O arrástralo aquí", "Or drag it here")}</p>
      {problem && !reading && (
        <p role="alert" className="w-full rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {problems[problem]}
        </p>
      )}
      <p className="flex max-w-md items-start gap-2.5 text-left text-[13px] leading-snug text-fg-muted">
        <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
        {t(
          "El archivo se lee en tu dispositivo y no se sube: solo guardamos los movimientos que confirmes.",
          "The file is read on your device and isn't uploaded: we only save the transactions you confirm.",
        )}
      </p>
      <input ref={inputRef} type="file" accept={ACCEPT} aria-label={t("Archivo del banco", "Bank file")} className="sr-only" tabIndex={-1} onChange={onChange} />
    </Card>
  );
}

const useCountLabel = () => {
  const { t, locale } = useI18n();
  return (count: number) => `${count.toLocaleString(locale)} ${count === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`;
};

/** Botón que deshace una importación completa, con confirmación. */
function UndoButton({ batch, onUndone }: { batch: ImportBatch; onUndone?: () => void }) {
  const { t } = useI18n();
  const countLabel = useCountLabel();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const undo = () =>
    startTransition(async () => {
      const result = await undoLastImportAction(batch.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? t("No hemos podido deshacerla. Comprueba tu conexión y vuelve a intentarlo.", "We couldn't undo it. Check your connection and try again."));
        return;
      }
      setConfirming(false);
      toast.success(t("Importación deshecha", "Import undone"), { description: t(`Borrados: ${countLabel(result.data.deleted)}`, `Deleted: ${countLabel(result.data.deleted)}`) });
      onUndone?.();
    });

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
          `Se borrarán los movimientos que trajo (${countLabel(batch.count)}), también los que hayas editado después. Lo demás se queda igual.`,
          `The transactions it brought in will be deleted (${countLabel(batch.count)}), including any you've edited since. Everything else stays the same.`,
        )}
        confirmLabel={t("Deshacer", "Undo")}
      />
    </>
  );
}

function LastImport({ batch }: { batch: ImportBatch }) {
  const { t, locale } = useI18n();
  const countLabel = useCountLabel();
  return (
    <Card as="section" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <CardTitle as="h2">{t("Última importación", "Latest import")}</CardTitle>
        <CardDescription>
          {countLabel(batch.count)} · {formatDate(dateInTimeZone(new Date(batch.createdAt)), "medium", locale)}
        </CardDescription>
      </div>
      <UndoButton batch={batch} />
    </Card>
  );
}

function ImportDone({ batch, onAgain }: { batch: ImportBatch; onAgain: () => void }) {
  const { t } = useI18n();
  const countLabel = useCountLabel();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const href = `${routes.transactions}?periodo=todo${batch.accountId ? `&cuenta=${encodeURIComponent(batch.accountId)}` : ""}`;
  return (
    <Card padding="lg" className="max-w-2xl">
      <div ref={ref} tabIndex={-1} className="flex flex-col items-center gap-4 text-center outline-hidden">
        <IconTile icon={<CircleCheck />} color="var(--success)" size="lg" />
        <div>
          <CardTitle as="h2">{t(`Importado: ${countLabel(batch.count)}`, `Imported: ${countLabel(batch.count)}`)}</CardTitle>
          <CardDescription>
            {t("Si algo no cuadra, puedes deshacer la importación entera mientras no importes otro archivo.", "If something looks off, you can undo the whole import until you import another file.")}
          </CardDescription>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          <Link href={href} className={buttonClasses()}>
            {t("Ver movimientos", "View transactions")}
          </Link>
          <Button variant="secondary" onClick={onAgain}>
            {t("Importar otro archivo", "Import another file")}
          </Button>
          <UndoButton batch={batch} onUndone={onAgain} />
        </div>
      </div>
    </Card>
  );
}
