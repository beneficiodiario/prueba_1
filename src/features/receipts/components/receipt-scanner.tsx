"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { toast } from "@/components/ui";
import type { TransactionRule } from "@/lib/db/schema";
import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { defaultAccount, type AccountOption } from "@/features/accounts/calc";
import { applyRules } from "@/features/rules/apply";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { todayISO } from "@/lib/dates";
import { setAiOcrConsent } from "../actions";
import { ReceiptImageError } from "../browser-image";
import { applyReview, mergeReview, settleCurrency, type SettledReceipt } from "../currency";
import { scanReceiptFile, terminateOcr, warmUpOcr, type ScanStage } from "../ocr-engine";
import type { SaveReceiptFields } from "../schemas";
import type { CategoryOption, ReviewCertainty, ReviewValues, ScanData } from "../types";
import { AiConsentSheet } from "./ai-consent-sheet";
import { CapturePanel } from "./capture-panel";
import { ReviewForm } from "./review-form";
import { ScanProgress } from "./scan-progress";
import { SuccessView } from "./success-view";

interface ReceiptScannerProps {
  categories: CategoryOption[];
  accounts: AccountOption[];
  /** Reglas de la persona: la revisión ya sale con la categoría y el comercio que ponen. */
  rules: readonly TransactionRule[];
  baseCurrency: string;
  aiAvailable: boolean;
  aiConsent: boolean;
}

type Phase =
  | { kind: "capture"; error: string | null }
  | { kind: "scanning"; previewUrl: string | null; stage: ScanStage | "ai"; percent: number }
  | { kind: "review"; data: ScanData }
  | { kind: "done"; amountCents: number; currency: string; merchant: string | null; transactionId: string; date: string; photoSkipped: string | null };

const EMPTY_CERTAINTY: ReviewCertainty = { total: "none", date: "none", merchant: "none", category: "none" };

function valuesFrom(
  parsed: SettledReceipt,
  categories: CategoryOption[],
  accounts: AccountOption[],
  rules: readonly TransactionRule[],
): ReviewValues {
  const main = defaultAccount(accounts);
  const { currency } = parsed;
  // Un ticket en otra moneda no puede ir a la cuenta principal sin revisar el importe.
  const accountId = main?.currency === currency ? main.id : null;
  const { changes } = applyRules(rules, { ...parsed, kind: "expense", amountCents: parsed.totalCents ?? 0, accountId });
  const suggested = changes.categoryId ?? parsed.categoryId;
  const categoryId = suggested && categories.some((c) => c.id === suggested) ? suggested : FALLBACK_CATEGORY.expense;
  return {
    amountCents: parsed.totalCents,
    currency,
    accountId,
    merchant: changes.merchant ?? parsed.merchant ?? "",
    date: parsed.date ?? todayISO(),
    // Si no se ha leído, no se supone la de ahora: el ticket puede ser de esta mañana.
    time: parsed.time ?? "",
    categoryId,
    paymentMethod: parsed.paymentMethod,
    taxCents: parsed.taxCents,
    note: "",
  };
}

/** Los datos que devuelve la IA (ya validados en el servidor) se consideran fiables. */
function aiCertainty(parsed: ParsedReceipt): ReviewCertainty {
  const c = (v: unknown) => (v === null ? "none" : "high");
  return { total: c(parsed.totalCents), date: c(parsed.date), merchant: c(parsed.merchant), category: c(parsed.categoryId) };
}

export function ReceiptScanner({ categories, accounts, rules, baseCurrency, aiAvailable, aiConsent: initialConsent }: ReceiptScannerProps) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>({ kind: "capture", error: null });
  const [values, setValues] = useState<ReviewValues | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [consent, setConsent] = useState(initialConsent);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const previewRef = useRef<string | null>(null);
  const scanIdRef = useRef(0);
  // Guardas síncronas: el estado de React no se actualiza a tiempo ante un doble toque.
  const savingRef = useRef(false);
  /** Campos que la persona ya ha tocado en la revisión: la IA no los pisa. */
  const touchedRef = useRef<Set<keyof ReviewValues>>(new Set());
  const topRef = useRef<HTMLDivElement>(null);

  // Libera el worker de OCR y la URL de la vista previa al salir de la pantalla.
  useEffect(
    () => () => {
      void terminateOcr();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const setPreview = useCallback((url: string | null) => {
    if (previewRef.current && previewRef.current !== url) URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
  }, []);

  const scrollTop = useCallback(
    () => topRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }),
    [reduced],
  );

  const runAi = useCallback(
    async (data: ScanData, scanId: number, silent: boolean) => {
      setAiBusy(true);
      try {
        const form = new FormData();
        form.set("image", data.storeBlob, "ticket.jpg");
        const res = await fetch("/api/receipts/extract", { method: "POST", body: form });
        const body = (await res.json().catch(() => null)) as { parsed?: ParsedReceipt | null } | null;
        if (scanIdRef.current !== scanId) return;
        const read = res.ok ? body?.parsed : null;
        if (!read || read.totalCents === null) {
          if (!silent) toast.info(t("La IA no ha podido leer mejor este ticket. Mantenemos la lectura del dispositivo.", "AI couldn’t read this receipt any better. We’ve kept your device’s reading."));
          return;
        }
        const parsed = settleCurrency(read, data.parsed.currency);
        // Los importes que leyó el dispositivo solo valen si las dos lecturas coinciden en la moneda.
        const sameCurrency = parsed.currency === data.parsed.currency;
        // Se combinan: lo que la IA no encuentre se queda como lo leyó el dispositivo.
        const merged: SettledReceipt = {
          merchant: parsed.merchant ?? data.parsed.merchant,
          date: parsed.date ?? data.parsed.date,
          time: parsed.time ?? data.parsed.time,
          totalCents: parsed.totalCents,
          taxCents: parsed.taxCents ?? (sameCurrency ? data.parsed.taxCents : null),
          currency: parsed.currency,
          categoryId: parsed.categoryId ?? data.parsed.categoryId,
          paymentMethod: parsed.paymentMethod ?? data.parsed.paymentMethod,
          items: parsed.items.length > 0 || !sameCurrency ? parsed.items : data.parsed.items,
          confidence: Math.max(parsed.confidence, data.parsed.confidence),
        };
        const certainty = aiCertainty(parsed);
        const nextData: ScanData = {
          ...data,
          engine: "claude",
          parsed: merged,
          certainty: {
            total: certainty.total,
            date: certainty.date === "high" ? "high" : data.certainty.date,
            merchant: certainty.merchant === "high" ? "high" : data.certainty.merchant,
            category: certainty.category === "high" ? "high" : data.certainty.category,
          },
        };
        setPhase({ kind: "review", data: nextData });
        // Lo que la persona ya haya corregido a mano se respeta; el resto se rellena con la IA.
        setValues((prev) => {
          const fromAi = valuesFrom(merged, categories, accounts, rules);
          return prev ? mergeReview(prev, fromAi, touchedRef.current) : fromAi;
        });
        if (!silent) toast.success(t("Lectura mejorada con IA", "Reading improved with AI"));
      } catch {
        if (!silent && scanIdRef.current === scanId) toast.info(t("La IA no está disponible ahora. Mantenemos la lectura del dispositivo.", "AI isn’t available right now. We’ve kept your device’s reading."));
      } finally {
        if (scanIdRef.current === scanId) setAiBusy(false);
      }
    },
    [accounts, categories, rules, t],
  );

  const handleFile = useCallback(
    async (file: File) => {
      const scanId = ++scanIdRef.current;
      let objectUrl: string | null = null;
      try {
        objectUrl = URL.createObjectURL(file);
      } catch {
        objectUrl = null;
      }
      setPreview(objectUrl);
      setErrors({});
      setPhase({ kind: "scanning", previewUrl: objectUrl, stage: "prepare", percent: 0 });
      scrollTop();
      try {
        const result = await scanReceiptFile(file, (p) => {
          if (scanIdRef.current !== scanId) return;
          setPhase((prev) => (prev.kind === "scanning" ? { ...prev, stage: p.stage, percent: Math.max(prev.percent, p.percent) } : prev));
        });
        if (scanIdRef.current !== scanId) return;
        const previewUrl = URL.createObjectURL(result.storeBlob);
        setPreview(previewUrl);
        const parsed = settleCurrency(result.analysis.parsed, defaultAccount(accounts)?.currency ?? baseCurrency);
        const nothing = parsed.totalCents === null && parsed.date === null && parsed.merchant === null;
        const data: ScanData = {
          engine: nothing ? "manual" : "tesseract",
          ocrText: result.text,
          parsed,
          certainty: nothing ? EMPTY_CERTAINTY : result.analysis.certainty,
          storeBlob: result.storeBlob,
          previewUrl,
          clientId: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined,
        };
        touchedRef.current = new Set();
        setValues(valuesFrom(parsed, categories, accounts, rules));
        setPhase({ kind: "review", data });
        // Con permiso dado, la IA repasa automáticamente las lecturas dudosas.
        const doubtful = result.analysis.certainty.total !== "high" || parsed.confidence < 0.75;
        if (aiAvailable && consent && doubtful) void runAi(data, scanId, true);
      } catch (error) {
        if (scanIdRef.current !== scanId) return;
        setPreview(null);
        const message =
          error instanceof ReceiptImageError
            ? error.text(lang)
            : t(
              "No hemos podido leer la foto en este dispositivo. Inténtalo de nuevo o prueba con otra foto.",
              "We couldn’t read the photo on this device. Try again or use another photo.",
            );
        setPhase({ kind: "capture", error: message });
      }
    },
    [accounts, aiAvailable, baseCurrency, categories, consent, lang, rules, runAi, scrollTop, setPreview, t],
  );

  const retake = () => {
    scanIdRef.current++;
    setPreview(null);
    setValues(null);
    setErrors({});
    setAiBusy(false);
    setPhase({ kind: "capture", error: null });
    scrollTop();
  };

  const improveWithAi = () => {
    if (phase.kind !== "review") return;
    if (!consent) {
      setConsentOpen(true);
      return;
    }
    void runAi(phase.data, scanIdRef.current, false);
  };

  const acceptConsent = async () => {
    setConsentSaving(true);
    const res = await setAiOcrConsent(true);
    setConsentSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setConsent(true);
    setConsentOpen(false);
    if (phase.kind === "review") void runAi(phase.data, scanIdRef.current, false);
  };

  const save = async () => {
    if (phase.kind !== "review" || !values || savingRef.current) return;
    const local: Record<string, string> = {};
    if (!values.amountCents || values.amountCents <= 0) local.amountCents = t("Escribe el importe del ticket.", "Enter the receipt amount.");
    if (!values.date) local.date = t("Elige la fecha del gasto.", "Choose the date of the expense.");
    if (values.taxCents !== null && values.amountCents !== null && values.taxCents >= values.amountCents) {
      local.taxCents = t("El IVA debe ser menor que el total.", "VAT must be less than the total.");
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setErrors({});
    savingRef.current = true;
    setSaving(true);
    const { data } = phase;
    const fields: SaveReceiptFields = {
      clientId: data.clientId,
      amountCents: values.amountCents as number,
      currency: values.currency,
      date: values.date,
      time: values.time || null,
      categoryId: values.categoryId,
      accountId: values.accountId,
      merchant: values.merchant.trim() || null,
      note: values.note.trim() || null,
      paymentMethod: values.paymentMethod,
      taxCents: values.taxCents,
      engine: data.engine,
      ocrText: data.ocrText.slice(0, 20_000) || null,
      parsed: data.parsed,
    };
    try {
      const form = new FormData();
      form.set("image", data.storeBlob, "ticket.jpg");
      form.set("fields", JSON.stringify(fields));
      const res = await fetch("/api/receipts", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as
        | { receiptId: string | null; transactionId: string; photoSkipped?: string; error?: undefined }
        | { error: string; fieldErrors?: Record<string, string> }
        | null;
      if (!res.ok || !body || body.error !== undefined) {
        const err = body && body.error !== undefined ? body : null;
        setErrors({ ...(err?.fieldErrors ?? {}), _: err?.error ?? t(
          "No hemos podido guardar el gasto. Inténtalo de nuevo.",
          "We couldn’t save the expense. Try again.",
        ) });
        return;
      }
      scanIdRef.current++;
      setPhase({
        kind: "done",
        amountCents: fields.amountCents,
        currency: values.currency,
        merchant: fields.merchant ?? null,
        transactionId: body.transactionId,
        date: fields.date,
        photoSkipped: body.photoSkipped ?? null,
      });
      setPreview(null);
      setValues(null);
      scrollTop();
      router.refresh();
    } catch {
      setErrors({ _: t(
        "Sin conexión. Comprueba tu red e inténtalo de nuevo: no perderás lo que has escrito.",
        "You’re offline. Check your connection and try again: you won’t lose what you’ve entered.",
      ) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const motionProps = reduced
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 16 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8, transition: { duration: 0.15 } },
        transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const },
      };

  return (
    <div ref={topRef} className="scroll-mt-4">
      <AnimatePresence mode="wait" initial={false}>
        {phase.kind === "capture" && (
          <motion.div key="capture" {...motionProps}>
            <CapturePanel onFile={handleFile} onIntent={warmUpOcr} error={phase.error} aiAutoUpload={aiAvailable && consent} />
          </motion.div>
        )}
        {phase.kind === "scanning" && (
          <motion.div key="scanning" {...motionProps}>
            <ScanProgress previewUrl={phase.previewUrl} stage={phase.stage} percent={phase.percent} />
          </motion.div>
        )}
        {phase.kind === "review" && values && (
          <motion.div key="review" {...motionProps}>
            <ReviewForm
              data={phase.data}
              values={values}
              onChange={(patch) => {
                for (const key of Object.keys(patch) as (keyof ReviewValues)[]) touchedRef.current.add(key);
                setValues((prev) => (prev ? applyReview(prev, patch) : prev));
                const keys = Object.keys(patch);
                if (keys.some((k) => errors[k])) setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))));
              }}
              categories={categories}
              accounts={accounts}
              errors={errors}
              saving={saving}
              aiAvailable={aiAvailable}
              aiBusy={aiBusy}
              onImproveWithAi={improveWithAi}
              onSave={save}
              onRetake={retake}
            />
          </motion.div>
        )}
        {phase.kind === "done" && (
          <motion.div key="done" {...motionProps}>
            <SuccessView
              amountCents={phase.amountCents}
              currency={phase.currency}
              merchant={phase.merchant}
              transactionId={phase.transactionId}
              date={phase.date}
              photoSkipped={phase.photoSkipped}
              onScanAnother={() => {
                warmUpOcr();
                setPhase({ kind: "capture", error: null });
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <AiConsentSheet open={consentOpen} onClose={() => setConsentOpen(false)} onAccept={acceptConsent} loading={consentSaving} />
    </div>
  );
}
