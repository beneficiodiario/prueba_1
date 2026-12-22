"use client";

import Link from "next/link";
import { Camera, Check } from "lucide-react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button, buttonClasses } from "@/components/ui";
import { formatMonthLabel, isOtherMonth } from "@/features/transactions/period";
import { formatDate, todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";

interface SuccessViewProps {
  amountCents: number;
  currency: string;
  merchant: string | null;
  transactionId: string;
  /** Fecha del gasto ("YYYY-MM-DD"): si es de otro mes, se avisa y los enlaces llevan a él. */
  date: string;
  /** Por qué no se ha guardado la foto, si no cabía. */
  photoSkipped: string | null;
  onScanAnother: () => void;
}

/** Momento de confirmación: breve y satisfactorio. */
export function SuccessView({ amountCents, currency, merchant, transactionId, date, photoSkipped, onScanAnother }: SuccessViewProps) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const month = isOtherMonth(date, todayISO()) ? date.slice(0, 7) : null;
  const list = month ? `${routes.transactions}?mes=${month}` : routes.transactions;
  return (
    <section aria-live="polite" className="flex flex-col items-center px-2 py-6 text-center">
      <div className="relative mb-6 flex size-28 items-center justify-center">
        {!reduced && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full bg-success/20"
            initial={{ scale: 0.4, opacity: 0.9 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
        <motion.span
          className="flex size-24 items-center justify-center rounded-full bg-success text-white shadow-e3"
          initial={reduced ? false : { scale: 0.3, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 18 }}
        >
          <motion.span initial={reduced ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, type: "spring", stiffness: 500, damping: 20 }}>
            <Check aria-hidden className="size-12" strokeWidth={3} />
          </motion.span>
        </motion.span>
      </div>
      <motion.div initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.5 }}>
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em] text-fg">{t("Gasto guardado", "Expense saved")}</h2>
        <p className="money mt-2 text-[40px] font-extrabold leading-none tracking-[-0.04em] text-fg">{formatMoney(amountCents, currency, { locale })}</p>
        {merchant && <p className="mt-2 text-fg-muted">{merchant}</p>}
        {month && (
          <p className="mx-auto mt-3 max-w-xs text-sm leading-snug text-fg-muted">
            {t(
              <>
                Se ha apuntado el {formatDate(date)}, la fecha del ticket: lo verás en{" "}
                <strong className="font-semibold text-fg">{formatMonthLabel(month)}</strong>.
              </>,
              <>
                It’s been recorded under {formatDate(date, "medium", locale)}, the date on the receipt: you’ll find it in{" "}
                <strong className="font-semibold text-fg">{formatMonthLabel(month, locale)}</strong>.
              </>,
            )}
          </p>
        )}
        {photoSkipped && (
          <p className="mx-auto mt-3 max-w-xs text-sm leading-snug text-fg-muted">
            {t("El gasto está apuntado, pero sin la foto.", "The expense is saved, but without the photo.")} {photoSkipped}
          </p>
        )}
      </motion.div>
      <div className="mt-8 flex w-full max-w-sm flex-col gap-2">
        <Button size="lg" fullWidth leftIcon={<Camera aria-hidden />} onClick={onScanAnother} className="shadow-glow">
          {t("Escanear otro", "Scan another")}
        </Button>
        <Link href={list} className={buttonClasses({ variant: "secondary", fullWidth: true })}>
          {month ? `${t("Ver", "View")} ${formatMonthLabel(month, locale)}` : t("Ver movimientos", "View transactions")}
        </Link>
        <Link
          href={`${list}${month ? "&" : "?"}editar=${encodeURIComponent(transactionId)}`}
          className="mt-1 inline-flex h-11 items-center justify-center text-sm font-medium text-brand-fg hover:underline"
        >
          {t("Editar este gasto", "Edit this expense")}
        </Link>
      </div>
    </section>
  );
}
